import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  GraduationCap,
  History,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Mic,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { copyTextToClipboard, formatClientApiError, sanitizeUserErrorMessage } from '../lib/apiClient';
import {
  useChatbotSpeechPlayback,
  useChatbotVoiceInput,
} from '../lib/chatbotVoice';
import {
  inferMaterialMimeType,
  uploadAndExtractMaterialFile,
  validateMaterialFile,
} from '../lib/materialUpload';
import { exportChatToPdf } from '../lib/pdfExport';
import { postSseStream } from '../lib/sseClient';
import {
  createAiMessage,
  createAiSession,
  createStudyMaterialRecord,
  deleteAiSession,
  getMaterialSignedUrl,
  getOptionalAccessToken,
  isSupabaseConfigured,
  listAiMessages,
  listAiSessions,
  recordStudyActivity,
  restoreSessionImageAttachment,
  updateAiSession,
  uploadSessionImageToStorage,
} from '../lib/supabase';
import type {
  AiMessageRecord,
  AiSessionRecord,
  ChatRagMeta,
  ChatRetrievedSource,
  ImageActionType,
  SnapImageAttachment,
  StudyMaterialRecord,
  StudySummaryRecord,
} from '../types/brainstine';
import { stripUnsupportedDisplaySymbols } from '../lib/scientificFormatter';
import {
  extractMessageVisualAids,
  migrateCachedMessageVisuals,
  rehydrateMessagesWithCachedVisuals,
  saveMessageVisualsToCache,
  toSummaryVisualAid,
} from '../lib/visualAidMapper';
import { notifyChatbotReply } from '../lib/pushNotifications';
import { AcademicContentRenderer } from './AcademicContentRenderer';
import { SummaryVisualBlock } from './SummaryVisualBlock';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import {
  compressImageFile,
  SnapAttachmentPreview,
  SnapTriggerButtons,
} from './SnapPhotoControl';
import { SubjectVisualBanner } from './SubjectVisualBanner';
import chatbotHeroImage from '../assets/images/ai_chatbot_humanoid_robot_1795861207608.jpg';

const CHAT_VISUALS_CACHE_KEY = 'brainstine_chat_visuals_v1';

interface AiChatWorkspaceProps {
  materials: StudyMaterialRecord[];
  summaries: StudySummaryRecord[];
  geminiConfigured: boolean;
  initialSessionId?: string | null;
  onConsumeInitialSession?: () => void;
  onMaterialAdded?: (material: StudyMaterialRecord) => void;
  onActivityRecorded: () => void;
  onSendImageToTutor: (attachment: SnapImageAttachment) => void;
}

export function AiChatWorkspace({
  materials,
  summaries,
  geminiConfigured,
  initialSessionId,
  onConsumeInitialSession,
  onMaterialAdded,
  onActivityRecorded,
  onSendImageToTutor,
}: AiChatWorkspaceProps) {
  const { user } = useAuth();

  const [sessions, setSessions] = useState<AiSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageRecord[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [historySidebarOpen, setHistorySidebarOpen] = useState(false);

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingStage, setLoadingStage] = useState<'understanding' | 'processing' | 'preparing'>('understanding');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiSessionRecord | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);

  // Document Context attachment & direct PDF upload
  const [contextPickerOpen, setContextPickerOpen] = useState(false);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null);
  const [localMaterials, setLocalMaterials] = useState<StudyMaterialRecord[]>([]);
  const [docUploadBusy, setDocUploadBusy] = useState(false);
  const [docUploadProgress, setDocUploadProgress] = useState(0);
  const [docUploadStage, setDocUploadStage] = useState<'uploading' | 'extracting'>('uploading');
  const [docUploadError, setDocUploadError] = useState<string | null>(null);
  const [lastFailedDocFile, setLastFailedDocFile] = useState<File | null>(null);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);
  const [pendingCloudMaterial, setPendingCloudMaterial] = useState<StudyMaterialRecord | null>(null);
  const [retryingCloudSync, setRetryingCloudSync] = useState(false);

  // Image Snap/Upload Context
  const [pendingImage, setPendingImage] = useState<SnapImageAttachment | null>(null);
  const [activeSessionImage, setActiveSessionImage] = useState<SnapImageAttachment | null>(null);
  const [signedImageUrls, setSignedImageUrls] = useState<Record<string, string>>({});

  // RAG Source References per message (in-memory for active session turns)
  const [messageRagById, setMessageRagById] = useState<
    Record<string, { sources: ChatRetrievedSource[]; ragMeta?: ChatRagMeta }>
  >({});
  const [expandedSourceKey, setExpandedSourceKey] = useState<string | null>(null);
  const [heroImageError, setHeroImageError] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionEpochRef = useRef(0);
  const pendingPersistRef = useRef<Promise<void> | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedDocPathRef = useRef<string | null>(null);
  const docUploadBufferRef = useRef<ArrayBuffer | null>(null);

  const handleVoiceError = useCallback((msg: string) => {
    setError(msg);
  }, []);

  const {
    isListening,
    interimTranscript,
    startListening,
    stopListening,
    cancelListening,
  } = useChatbotVoiceInput({
    currentInput: inputText,
    onInputChange: setInputText,
    onError: handleVoiceError,
  });

  const speechPlayback = useChatbotSpeechPlayback(handleVoiceError);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!sending) {
      setElapsedSeconds(0);
      setLoadingStage('understanding');
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [sending]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  const availableMaterials = useMemo(() => {
    const merged = [...localMaterials, ...materials];
    const seen = new Set<string>();
    return merged.filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [localMaterials, materials]);

  const activeDocumentContext = useMemo(() => {
    if (selectedMaterialId) {
      const mat = availableMaterials.find((m) => m.id === selectedMaterialId);
      if (mat) {
        return {
          id: mat.id,
          title: mat.title,
          type: `Uploaded ${mat.material_type.toUpperCase()} Material`,
          content: mat.extracted_text,
        };
      }
    }
    if (selectedSummaryId) {
      const sum = summaries.find((s) => s.id === selectedSummaryId);
      if (sum) {
        return {
          id: sum.id,
          title: sum.title,
          type: 'Saved Study Summary',
          content: sum.markdown_content,
        };
      }
    }
    return null;
  }, [availableMaterials, summaries, selectedMaterialId, selectedSummaryId]);

  useEffect(() => {
    if (
      selectedMaterialId &&
      !availableMaterials.some((m) => m.id === selectedMaterialId)
    ) {
      setSelectedMaterialId(null);
    }
  }, [availableMaterials, selectedMaterialId]);

  useEffect(() => {
    if (selectedSummaryId && !summaries.some((s) => s.id === selectedSummaryId)) {
      setSelectedSummaryId(null);
    }
  }, [summaries, selectedSummaryId]);

  const loadSessions = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setLoadingSessions(false);
      return;
    }
    try {
      const list = await listAiSessions(user.id, 'chat');
      setSessions(list);
    } catch (err) {
      console.warn('Could not load chat sessions:', err);
    } finally {
      setLoadingSessions(false);
    }
  }, [user]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Resolve signed URLs for stored message images
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const pathsToResolve = messages
      .map((m) => m.image_path)
      .filter((p): p is string => Boolean(p && !signedImageUrls[p]));

    if (pathsToResolve.length === 0) return;

    let cancelled = false;
    Promise.all(
      pathsToResolve.map(async (path) => {
        try {
          const url = await getMaterialSignedUrl(path);
          return [path, url] as const;
        } catch {
          return null;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) updates[entry[0]] = entry[1];
      }
      if (Object.keys(updates).length > 0) {
        setSignedImageUrls((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [messages, signedImageUrls]);

  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const handleSelectSession = useCallback(async (session: AiSessionRecord) => {
    sessionEpochRef.current += 1;
    pendingPersistRef.current = null;
    abortControllerRef.current?.abort();
    if (isListening) cancelListening();
    speechPlayback.stop();
    inFlightRef.current = false;
    setSending(false);
    setLoadingStage('understanding');
    setExpandedSourceKey(null);
    activeSessionIdRef.current = session.id;
    setActiveSessionId(session.id);
    setSelectedMaterialId(session.attached_material_id);
    setSelectedSummaryId(session.attached_summary_id);
    setPendingImage(null);
    setActiveSessionImage(null);
    setError(null);
    setHistorySidebarOpen(false);

    if (!user || !isSupabaseConfigured) return;
    setLoadingMessages(true);
    try {
      const [loaded, restoredImage] = await Promise.all([
        listAiMessages(user.id, session.id),
        session.active_image_path
          ? restoreSessionImageAttachment(session.active_image_path, session.active_image_mime)
          : Promise.resolve(null),
      ]);
      if (activeSessionIdRef.current !== session.id) return;
      setMessages(rehydrateMessagesWithCachedVisuals(CHAT_VISUALS_CACHE_KEY, loaded));
      if (restoredImage) {
        setActiveSessionImage(restoredImage);
      }
    } catch (err: unknown) {
      setError(sanitizeUserErrorMessage(err, 'loading your conversation'));
    } finally {
      setLoadingMessages(false);
    }
  }, [user, isListening, cancelListening, speechPlayback]);

  useEffect(() => {
    if (!initialSessionId || loadingSessions) return;
    const match = sessions.find((s) => s.id === initialSessionId);
    if (match) {
      handleSelectSession(match);
    }
    onConsumeInitialSession?.();
  }, [initialSessionId, loadingSessions, sessions, handleSelectSession, onConsumeInitialSession]);

  const handleNewChat = () => {
    sessionEpochRef.current += 1;
    pendingPersistRef.current = null;
    abortControllerRef.current?.abort();
    if (isListening) cancelListening();
    speechPlayback.stop();
    inFlightRef.current = false;
    setSending(false);
    setLoadingStage('understanding');
    setExpandedSourceKey(null);
    setMessageRagById({});
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setSelectedMaterialId(null);
    setSelectedSummaryId(null);
    setContextPickerOpen(false);
    setMessages([]);
    setInputText('');
    setPendingImage(null);
    setActiveSessionImage(null);
    setError(null);
    setHistorySidebarOpen(false);
  };

  const requestDeleteSession = (
    e: React.MouseEvent,
    session: AiSessionRecord
  ) => {
    e.stopPropagation();
    setDeleteTarget(session);
  };

  const confirmDeleteSession = async () => {
    if (!user || !isSupabaseConfigured || !deleteTarget) return;
    const sessionId = deleteTarget.id;
    setDeletingSession(true);
    try {
      await deleteAiSession(user.id, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        handleNewChat();
      }
      setDeleteTarget(null);
      onActivityRecorded();
    } catch (err: unknown) {
      setError(sanitizeUserErrorMessage(err, 'deleting your conversation'));
    } finally {
      setDeletingSession(false);
    }
  };

  const handleAttachContext = async (
    materialId: string | null,
    summaryId: string | null
  ) => {
    setSelectedMaterialId(materialId);
    setSelectedSummaryId(summaryId);
    setContextPickerOpen(false);

    const isLocalEphemeral = Boolean(materialId && materialId.startsWith('local-doc-'));
    if (user && isSupabaseConfigured && activeSessionId && !isLocalEphemeral) {
      try {
        await updateAiSession(user.id, activeSessionId, {
          attached_material_id: materialId,
          attached_summary_id: summaryId,
        });
      } catch (err) {
        console.warn('Could not persist chat session context attachment:', err);
      }
    }
  };

  const handleDocumentFileChosen = async (file: File | null) => {
    if (!file || docUploadBusy) return;

    const isSameRetry = Boolean(lastFailedDocFile && lastFailedDocFile === file);
    if (!isSameRetry) {
      stagedDocPathRef.current = null;
      docUploadBufferRef.current = null;
    }
    if (docFileInputRef.current) {
      docFileInputRef.current.value = '';
    }

    setDocUploadError(null);
    setError(null);
    setLastFailedDocFile(file);

    const validation = validateMaterialFile(file);
    if (!validation.valid) {
      const errMsg = validation.error || 'Unsupported file type.';
      setDocUploadError(errMsg);
      setError(errMsg);
      return;
    }

    setDocUploadBusy(true);
    setDocUploadStage('uploading');
    setDocUploadProgress(12);

    try {
      let preparedFile = file;
      const inferredMime = inferMaterialMimeType(file.name, file.type);
      let uploadBuffer = docUploadBufferRef.current;

      if (validation.type === 'image' && inferredMime !== 'image/gif') {
        preparedFile = await compressImageFile(file);
        uploadBuffer = await preparedFile.arrayBuffer();
        docUploadBufferRef.current = uploadBuffer;
      } else if (!uploadBuffer) {
        try {
          uploadBuffer = await file.arrayBuffer();
          if (uploadBuffer.byteLength === 0) {
            throw new Error(`"${file.name}" appears empty (0 bytes) and cannot be uploaded.`);
          }
          docUploadBufferRef.current = uploadBuffer;
          preparedFile = new File([uploadBuffer], file.name, {
            type: inferredMime,
            lastModified: file.lastModified || Date.now(),
          });
          setLastFailedDocFile(preparedFile);
        } catch (readErr) {
          if (readErr instanceof Error && readErr.message.includes('0 bytes')) {
            throw readErr;
          }
          throw new Error(
            `Unable to read "${file.name}" from your device. Please re-select the file and try again.`
          );
        }
      }

      const finalMime = inferMaterialMimeType(
        preparedFile.name,
        preparedFile.type || inferredMime
      );

      const { result: extracted, storagePath } = await uploadAndExtractMaterialFile({
        file: preparedFile,
        preparedBuffer: uploadBuffer ?? undefined,
        title: file.name.replace(/\.[^/.]+$/, ''),
        userId: user?.id || null,
        isSupabaseConfigured,
        stagedStoragePath: stagedDocPathRef.current,
        onStagedPath: (path) => {
          stagedDocPathRef.current = path;
        },
        onStageChange: (stageLabel) => setDocUploadStage(stageLabel),
        onProgress: (pct) => setDocUploadProgress(pct),
      });

      if (!extracted.extractedText || extracted.extractedText.trim().length < 20) {
        throw new Error(
          'Could not extract readable text from this file. Please try another document.'
        );
      }

      let attachedRecord: StudyMaterialRecord = {
        id: `local-doc-${Date.now()}`,
        user_id: user?.id || 'local',
        title: extracted.title || file.name.replace(/\.[^/.]+$/, ''),
        material_type: extracted.materialType || validation.type || 'pdf',
        file_name: preparedFile.name,
        file_size: preparedFile.size,
        mime_type: extracted.mimeType || finalMime,
        storage_path: storagePath || stagedDocPathRef.current,
        extracted_text: extracted.extractedText,
        word_count: extracted.wordCount,
        chunk_count: extracted.chunkCount ?? 1,
        created_at: new Date().toISOString(),
      };

      setCloudSyncNotice(null);
      setPendingCloudMaterial(null);

      if (user && isSupabaseConfigured) {
        try {
          const saved = await createStudyMaterialRecord({
            userId: user.id,
            title: attachedRecord.title,
            materialType: attachedRecord.material_type,
            fileName: attachedRecord.file_name,
            fileSize: attachedRecord.file_size,
            mimeType: attachedRecord.mime_type,
            storagePath: attachedRecord.storage_path,
            extractedText: attachedRecord.extracted_text,
            wordCount: attachedRecord.word_count,
            chunkCount: attachedRecord.chunk_count,
          });
          attachedRecord = saved;
          onMaterialAdded?.(saved);
          onActivityRecorded();
        } catch (dbErr) {
          console.warn('Chat document uploaded and attached locally; cloud sync deferred:', dbErr);
          setPendingCloudMaterial(attachedRecord);
          setCloudSyncNotice(
            'Your document was extracted and attached to this chat, but cloud library saving failed.'
          );
        }
      }

      setLocalMaterials((prev) => [
        attachedRecord,
        ...prev.filter((m) => m.id !== attachedRecord.id),
      ]);
      await handleAttachContext(attachedRecord.id, null);
      setLastFailedDocFile(null);
      stagedDocPathRef.current = null;
      docUploadBufferRef.current = null;
      setDocUploadProgress(100);
      if (docFileInputRef.current) {
        docFileInputRef.current.value = '';
      }
    } catch (err: unknown) {
      const msg = formatClientApiError(
        err,
        'extracting uploaded file',
        'Content extraction timed out. Please try again.'
      );
      setDocUploadError(msg);
      setError(msg);
    } finally {
      setDocUploadBusy(false);
    }
  };

  const handleRetryCloudMaterialSync = async () => {
    if (!user || !isSupabaseConfigured || !pendingCloudMaterial || retryingCloudSync) return;
    setRetryingCloudSync(true);
    setError(null);
    const localTempId = pendingCloudMaterial.id;
    try {
      const saved = await createStudyMaterialRecord({
        userId: user.id,
        title: pendingCloudMaterial.title,
        materialType: pendingCloudMaterial.material_type,
        fileName: pendingCloudMaterial.file_name,
        fileSize: pendingCloudMaterial.file_size,
        mimeType: pendingCloudMaterial.mime_type,
        storagePath: pendingCloudMaterial.storage_path,
        extractedText: pendingCloudMaterial.extracted_text,
        wordCount: pendingCloudMaterial.word_count,
        chunkCount: pendingCloudMaterial.chunk_count,
      });
      setLocalMaterials((prev) => [saved, ...prev.filter((m) => m.id !== localTempId && m.id !== saved.id)]);
      if (selectedMaterialId === localTempId) {
        await handleAttachContext(saved.id, null);
      }
      setPendingCloudMaterial(null);
      setCloudSyncNotice(null);
      onMaterialAdded?.(saved);
      onActivityRecorded();
    } catch (err: unknown) {
      setCloudSyncNotice(
        `Still unable to sync to your cloud library: ${sanitizeUserErrorMessage(
          err,
          'saving your study material'
        )}. You can keep chatting locally or retry.`
      );
    } finally {
      setRetryingCloudSync(false);
    }
  };

  const handleExportChatPdf = async (targetMsgId?: string) => {
    if (exportingPdfId || messages.length === 0) return;
    const lockId = targetMsgId || 'session';
    setExportingPdfId(lockId);
    try {
      const targetMessages = targetMsgId
        ? messages.filter((m) => m.id === targetMsgId)
        : messages;
      if (targetMessages.length === 0) return;

      await exportChatToPdf({
        title: activeSession?.title || 'AI Academic Chat Notes',
        subjectArea: activeSession?.subject_area,
        documentTitle: activeDocumentContext?.title,
        messages: targetMessages.map((m) => {
          const uploadedSrc =
            m.localPreviewUrl || (m.image_path ? signedImageUrls[m.image_path] : undefined);
          const msgVisuals = extractMessageVisualAids(m).map((vis) => ({
            url: vis.imageUrl,
            caption: vis.caption || vis.title,
          }));
          const imageSources = [
            ...(uploadedSrc ? [{ url: uploadedSrc, caption: 'Attached Study Image' }] : []),
            ...msgVisuals,
          ];
          return {
            role: m.role,
            content: m.content,
            knowledgeSource: messageRagById[m.id]?.ragMeta?.knowledgeSource,
            sources: messageRagById[m.id]?.sources?.map((s) => ({
              documentTitle: s.documentTitle,
              pageNumber: s.pageNumber,
            })),
            imageSources,
          };
        }),
      });
    } catch (err) {
      setError(sanitizeUserErrorMessage(err, 'generating your PDF notes'));
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      const ok = await copyTextToClipboard(text);
      if (ok) {
        setCopiedId(id);
        setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const sendMessage = async (options?: {
    overrideText?: string;
    imageAction?: ImageActionType;
    explanationStyle?: 'default' | 'shorter' | 'simpler' | 'detailed';
  }) => {
    if (inFlightRef.current) return;
    if (isListening) {
      stopListening();
    }

    const cleanText = (options?.overrideText ?? inputText).trim();
    const imageToSend = pendingImage || activeSessionImage;

    if (!cleanText && !pendingImage && !options?.imageAction) {
      setError('Enter a question or attach an image to ask Brainstine AI Chat.');
      return;
    }

    inFlightRef.current = true;
    const turnEpoch = sessionEpochRef.current;
    setError(null);
    setSending(true);
    setLoadingStage('understanding');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const isFirstTurn = messages.length === 0;
    const isNewPendingImage = Boolean(pendingImage);
    const outgoingImage = pendingImage;
    const previousActiveImage = activeSessionImage;
    const typedInputSnapshot = !options?.overrideText ? inputText : null;

    if (!options?.overrideText) {
      setInputText('');
    }
    if (pendingImage) {
      setActiveSessionImage(pendingImage);
      setPendingImage(null);
    }

    const displayUserContent =
      cleanText ||
      (options?.imageAction
        ? `Analyze attached image (${options.imageAction.replace('_', ' ')})`
        : 'Analyze attached study image');

    const tempUserId = `local-user-${Date.now()}`;
    const tempUserMsg: AiMessageRecord = {
      id: tempUserId,
      session_id: activeSessionIdRef.current || 'local',
      user_id: user?.id || 'local',
      role: 'user',
      content: displayUserContent,
      image_path: null,
      image_mime: outgoingImage?.mimeType || null,
      action_tag: options?.imageAction || null,
      created_at: new Date().toISOString(),
      localPreviewUrl: outgoingImage?.previewUrl,
    };

    const historyForApi = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, tempUserMsg]);

    let latestSources: ChatRetrievedSource[] = [];
    let latestRagMeta: ChatRagMeta | undefined;

    try {
      // Ensure any rapid back-to-back turn on the same session joins the saved session ID cleanly
      if (pendingPersistRef.current) {
        await pendingPersistRef.current.catch(() => {});
        if (controller.signal.aborted || sessionEpochRef.current !== turnEpoch) {
          return;
        }
      }

      const accessToken = isSupabaseConfigured ? await getOptionalAccessToken() : null;

      const isLocalAttachment = Boolean(
        selectedMaterialId && selectedMaterialId.startsWith('local-doc-')
      );

      const data = await postSseStream<{
        reply: string;
        suggestedTitle?: string;
        subjectArea?: string;
        sources?: ChatRetrievedSource[];
        ragMeta?: ChatRagMeta;
        visualAid?: AiMessageRecord['visualAid'];
        visualAids?: AiMessageRecord['visualAids'];
      }>({
        url: '/api/ai/chat/stream',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        body: {
          message: displayUserContent,
          history: historyForApi,
          documentContext: activeDocumentContext,
          attachedDocumentId:
            (!isLocalAttachment ? selectedMaterialId : null) || selectedSummaryId || null,
          userId: user?.id || null,
          image: imageToSend
            ? { data: imageToSend.base64, mimeType: imageToSend.mimeType }
            : null,
          imageAction: options?.imageAction,
          explanationStyle: options?.explanationStyle || 'default',
          needsTitle: isFirstTurn,
        },
        signal: controller.signal,
        idleTimeoutMs: 75000,
        fallbackErrorMessage:
          'Unable to get a response from AI Academic Chat. Your message has been preserved—please try again.',
        contextAction: 'generating an AI Academic Chat response',
        onSources: (payload) => {
          const srcs = Array.isArray(payload.sources)
            ? (payload.sources as ChatRetrievedSource[])
            : [];
          const meta = (payload.ragMeta as ChatRagMeta | undefined) || undefined;
          latestSources = srcs;
          latestRagMeta = meta;
          setLoadingStage((prev) => (prev === 'preparing' ? prev : 'processing'));
        },
        onChunk: () => {
          setLoadingStage('preparing');
        },
      });

      if (controller.signal.aborted || sessionEpochRef.current !== turnEpoch) {
        return;
      }

      const assistantReply = String(data.reply || '')
        .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
        .replace(/<thought\b[^>]*>[\s\S]*?<\/thought>/gi, '')
        .replace(/\[\[CHAT_META:[\s\S]*$/gi, '')
        .trim();

      const suggestedTitle: string | undefined = data.suggestedTitle;
      const subjectArea: string | undefined = data.subjectArea;
      const finalSources: ChatRetrievedSource[] = Array.isArray(data.sources)
        ? data.sources
        : latestSources;
      const finalRagMeta: ChatRagMeta | undefined = data.ragMeta ?? latestRagMeta;

      const sessionSnapshotId = activeSessionIdRef.current;
      const finalAssistantId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const visualAidsPayload = extractMessageVisualAids(data);
      saveMessageVisualsToCache(CHAT_VISUALS_CACHE_KEY, finalAssistantId, visualAidsPayload);
      const finalAssistantMsg: AiMessageRecord = {
        id: finalAssistantId,
        session_id: sessionSnapshotId || 'local',
        user_id: user?.id || 'local',
        role: 'assistant',
        content: assistantReply,
        image_path: null,
        image_mime: null,
        action_tag: options?.explanationStyle || options?.imageAction || null,
        created_at: new Date().toISOString(),
        visualAid: visualAidsPayload[0] ?? null,
        visualAids: visualAidsPayload,
      };

      // Commit the ONE final validated answer immediately and clear loading state before persistence
      setMessages((prev) => [...prev, finalAssistantMsg]);
      if (finalSources.length > 0 || finalRagMeta) {
        setMessageRagById((prev) => ({
          ...prev,
          [finalAssistantId]: { sources: finalSources, ragMeta: finalRagMeta },
        }));
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setSending(false);
      inFlightRef.current = false;

      if (assistantReply) {
        notifyChatbotReply(assistantReply, sessionSnapshotId || undefined);
      }

      if (user && isSupabaseConfigured) {
        const persistTask = (async () => {
          let resolvedSessionId = sessionSnapshotId;
          let uploadedImagePath: string | null = null;
          try {
            if (isNewPendingImage && outgoingImage?.file) {
              try {
                uploadedImagePath = await uploadSessionImageToStorage(
                  user.id,
                  outgoingImage.file
                );
              } catch (uploadErr) {
                console.warn('Optional session image upload failed:', uploadErr);
              }
            }

            if (!resolvedSessionId) {
              const persistMaterialId =
                selectedMaterialId && !selectedMaterialId.startsWith('local-doc-')
                  ? selectedMaterialId
                  : null;
              const created = await createAiSession({
                userId: user.id,
                sessionType: 'chat',
                title:
                  suggestedTitle ||
                  displayUserContent.slice(0, 48) ||
                  'Academic Study Chat',
                subjectArea: subjectArea || 'General Studies',
                attachedMaterialId: persistMaterialId,
                attachedSummaryId: selectedSummaryId,
                activeImagePath: uploadedImagePath,
                activeImageMime: outgoingImage?.mimeType || null,
              });
              resolvedSessionId = created.id;
              if (sessionEpochRef.current === turnEpoch) {
                activeSessionIdRef.current = created.id;
                setActiveSessionId(created.id);
              }
              setSessions((prev) => [created, ...prev]);
            } else {
              const updates: Partial<AiSessionRecord> = {};
              if (suggestedTitle) updates.title = suggestedTitle;
              if (subjectArea) updates.subject_area = subjectArea;
              if (uploadedImagePath) {
                updates.active_image_path = uploadedImagePath;
                updates.active_image_mime = outgoingImage?.mimeType || null;
              }
              await updateAiSession(user.id, resolvedSessionId, updates);
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === resolvedSessionId
                    ? {
                        ...s,
                        ...(suggestedTitle ? { title: suggestedTitle } : {}),
                        ...(subjectArea ? { subject_area: subjectArea } : {}),
                        updated_at: new Date().toISOString(),
                      }
                    : s
                )
              );
            }

            const [savedUserMsg, savedAssistantMsg] = await Promise.all([
              createAiMessage({
                sessionId: resolvedSessionId,
                userId: user.id,
                role: 'user',
                content: displayUserContent,
                imagePath: uploadedImagePath,
                imageMime: outgoingImage?.mimeType || null,
                actionTag: options?.imageAction || null,
              }),
              createAiMessage({
                sessionId: resolvedSessionId,
                userId: user.id,
                role: 'assistant',
                content: assistantReply,
                actionTag: options?.explanationStyle || options?.imageAction || null,
              }),
            ]);

            if (isFirstTurn) {
              await recordStudyActivity({
                userId: user.id,
                activityType: 'chat',
                title: suggestedTitle || 'AI Academic Chat',
                detail: `${subjectArea || 'Academic'} · ${displayUserContent.slice(0, 72)}`,
                materialType: outgoingImage ? 'image' : 'text',
              });
              onActivityRecorded();
            }

            const persistedAids = migrateCachedMessageVisuals(
              CHAT_VISUALS_CACHE_KEY,
              finalAssistantId,
              savedAssistantMsg.id,
              visualAidsPayload
            );

            if (sessionEpochRef.current === turnEpoch) {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === tempUserId) {
                    return { ...savedUserMsg, localPreviewUrl: outgoingImage?.previewUrl };
                  }
                  if (m.id === finalAssistantId) {
                    return {
                      ...savedAssistantMsg,
                      visualAid: persistedAids[0] ?? null,
                      visualAids: persistedAids,
                    };
                  }
                  return m;
                })
              );
              if (finalSources.length > 0 || finalRagMeta) {
                setMessageRagById((prev) => {
                  const next = { ...prev };
                  delete next[finalAssistantId];
                  next[savedAssistantMsg.id] = { sources: finalSources, ragMeta: finalRagMeta };
                  return next;
                });
              }
            }
          } catch (persistErr: unknown) {
            if (sessionEpochRef.current === turnEpoch) {
              setError(
                `Response generated, but could not save to your history right now: ${sanitizeUserErrorMessage(
                  persistErr,
                  'saving your message'
                )}`
              );
            }
          }
        })();

        pendingPersistRef.current = persistTask;
        persistTask.finally(() => {
          if (pendingPersistRef.current === persistTask) {
            pendingPersistRef.current = null;
          }
        });
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' && controller.signal.aborted) {
        setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
        return;
      }
      setError(formatClientApiError(err, 'contacting AI Academic Chat'));
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
      if (typedInputSnapshot !== null) {
        setInputText(typedInputSnapshot);
      }
      if (isNewPendingImage && outgoingImage) {
        setPendingImage(outgoingImage);
        setActiveSessionImage(previousActiveImage);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setSending(false);
        inFlightRef.current = false;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!inFlightRef.current && !sending) {
        sendMessage();
      }
    }
  };

  const previewAttachment = pendingImage || activeSessionImage;

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-10.75rem)] lg:flex-row">
      {/* Left Conversation History Sidebar */}
      <aside
        className={`${
          historySidebarOpen ? 'block' : 'hidden'
        } w-full shrink-0 flex-col rounded-2xl border border-slate-200 bg-white lg:flex lg:w-72 dark:border-slate-800 dark:bg-[#0D162B]`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 select-none dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Chat History
            </h2>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-[#0F1E3D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192F5D] sm:min-h-8 sm:px-2.5 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="max-h-64 flex-1 overflow-y-auto p-2.5 lg:max-h-none">
          {!isSupabaseConfigured ? (
            <p className="p-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Current session active locally. Sign in when cloud sync is enabled to save and reopen chat history across sessions.
            </p>
          ) : loadingSessions ? (
            <div className="space-y-2 p-2">
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : sessions.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <MessageSquareText className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Your saved academic conversations will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <div
                    key={session.id}
                    onClick={() => handleSelectSession(session)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectSession(session);
                      }
                    }}
                    className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors select-none ${
                      isActive
                        ? 'bg-blue-50 text-blue-950 dark:bg-blue-950/50 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {session.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {session.subject_area} · {new Date(session.updated_at).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => requestDeleteSession(e, session)}
                      aria-label={`Delete ${session.title}`}
                      className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-md p-1 text-slate-400 opacity-75 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 sm:min-h-0 sm:min-w-0 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Conversational Panel */}
      <section className="flex min-h-[480px] sm:min-h-[540px] min-w-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-2xl border-0 sm:border border-slate-200 bg-[#081124] lg:bg-white dark:border-slate-800 dark:bg-[#0D162B]">
        {/* Top Chat Workspace Bar - Hidden on mobile viewports as requested */}
        <header className="hidden lg:flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 px-3.5 py-3 select-none sm:gap-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHistorySidebarOpen((prev) => !prev)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>History</span>
              </button>
              <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                {activeSession?.title || 'AI Academic Chatbot'}
              </h1>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {activeSession?.subject_area || 'All academic subjects'}
              {activeDocumentContext
                ? ` · Grounded in "${activeDocumentContext.title}"`
                : ' · Context-aware Q&A, problem solving & photo analysis'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Document Context Picker */}
            <div
              className="relative"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && contextPickerOpen) {
                  e.stopPropagation();
                  setContextPickerOpen(false);
                }
              }}
            >
              <button
                type="button"
                onClick={() => setContextPickerOpen((prev) => !prev)}
                className={`inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeDocumentContext
                    ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden min-[380px]:inline">
                  {activeDocumentContext ? 'Study Doc Attached' : 'PDF / Study Doc'}
                </span>
                <span className="min-[380px]:hidden">
                  {activeDocumentContext ? 'Attached' : 'PDF / Doc'}
                </span>
              </button>

              {contextPickerOpen && (
                <div className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2.5rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-[#0B1325]">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Ground Chat in Study Material
                    </p>
                    <button
                      type="button"
                      onClick={() => setContextPickerOpen(false)}
                      aria-label="Close document picker"
                      className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    <button
                      type="button"
                      disabled={docUploadBusy}
                      onClick={() => docFileInputRef.current?.click()}
                      className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0F1E3D] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      {docUploadBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>
                            {docUploadStage === 'uploading'
                              ? `Uploading (${docUploadProgress}%)...`
                              : 'Extracting text...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Upload PDF or Study File</span>
                        </>
                      )}
                    </button>

                    {docUploadError && (
                      <div className="flex items-start justify-between gap-2 border-l-2 border-red-500 pl-2.5 py-0.5 text-[11px] text-red-700 dark:border-red-400 dark:text-red-300">
                        <span className="break-words">{docUploadError}</span>
                        {lastFailedDocFile && (
                          <button
                            type="button"
                            onClick={() => handleDocumentFileChosen(lastFailedDocFile)}
                            className="shrink-0 font-semibold underline hover:no-underline"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-2.5 max-h-56 space-y-2 overflow-y-auto">
                    {activeDocumentContext && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={docUploadBusy}
                          onClick={() => docFileInputRef.current?.click()}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Replace File
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAttachContext(null, null)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-center text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                        >
                          Remove
                        </button>
                      </div>
                    )}

                    {availableMaterials.length === 0 && summaries.length === 0 ? (
                      <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                        Upload a PDF or select saved materials and summaries here.
                      </p>
                    ) : (
                      <>
                        {availableMaterials.length > 0 && (
                          <div>
                            <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Study Materials
                            </p>
                            <div className="mt-1 space-y-1">
                              {availableMaterials.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => handleAttachContext(m.id, null)}
                                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    selectedMaterialId === m.id
                                      ? 'bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-cyan-300'
                                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">{m.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {summaries.length > 0 && (
                          <div>
                            <p className="px-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Saved Summaries
                            </p>
                            <div className="mt-1 space-y-1">
                              {summaries.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => handleAttachContext(null, s.id)}
                                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    selectedSummaryId === s.id
                                      ? 'bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-cyan-300'
                                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{s.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                disabled={Boolean(exportingPdfId)}
                onClick={() => void handleExportChatPdf()}
                title="Download full conversation as PDF"
                className="inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {exportingPdfId === 'session' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Export PDF</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="New AI chat"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">New</span>
            </button>
          </div>
        </header>

        <input
          ref={docFileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md"
          onChange={(e) => {
            void handleDocumentFileChosen(e.target.files?.[0] || null);
          }}
          className="sr-only"
          aria-label="Upload PDF or study document for chat"
        />

        {!geminiConfigured && (
          <div className="mx-3.5 sm:mx-5 mt-3.5 flex items-start gap-2.5 border-l-2 border-amber-500 pl-3 py-1 text-xs text-amber-800 dark:border-amber-400 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div>
              <p className="font-semibold">AI Academic Chat Temporarily Unavailable</p>
              <p className="mt-0.5">
                Live AI Academic Chat and image analysis are temporarily unavailable right now.
                Please try again shortly. Your saved conversation history remains browsable.
              </p>
            </div>
          </div>
        )}

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-5 sm:py-5">
          {loadingMessages ? (
            <div className="flex h-full items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center py-2 text-center sm:py-6">
              <figure className="w-full overflow-hidden rounded-none sm:rounded-2xl border-x-0 sm:border border-slate-200/90 bg-slate-100 shadow-sm dark:border-slate-800 dark:bg-slate-900 -mx-3.5 sm:mx-0">
                {!heroImageError ? (
                  <img
                    src={chatbotHeroImage}
                    alt="Sophisticated humanoid AI robot in a modern digital research environment"
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageError(true)}
                    className="aspect-video max-h-56 sm:max-h-72 lg:max-h-80 w-full object-cover object-[center_18%]"
                  />
                ) : (
                  <div className="flex aspect-video max-h-56 sm:max-h-72 lg:max-h-80 w-full flex-col items-center justify-center bg-gradient-to-br from-[#0F1E3D] via-[#163462] to-[#0B1730] p-6 text-white">
                    <MessageSquareText className="h-9 w-9 text-cyan-300" aria-hidden="true" />
                    <p className="mt-2 font-display text-sm font-semibold text-white">
                      AI Academic Chatbot
                    </p>
                  </div>
                )}
              </figure>
              <h3 className="mt-4 sm:mt-5 font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                AI Academic Chatbot
              </h3>
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-200 sm:text-sm dark:text-slate-300">
                Type any academic question, problem, or topic below. Ask for step-by-step solutions, explanations, or attach your study materials for targeted answers.
              </p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const imgSrc =
                  msg.localPreviewUrl ||
                  (msg.image_path ? signedImageUrls[msg.image_path] : undefined);
                const isLatestAssistant = !isUser && idx === messages.length - 1;

                const isSpeakingThisMessage =
                  speechPlayback.activeMessageId === msg.id &&
                  speechPlayback.status === 'speaking';
                const isPausedThisMessage =
                  speechPlayback.activeMessageId === msg.id &&
                  speechPlayback.status === 'paused';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`min-w-0 rounded-2xl ${
                        isUser
                          ? 'max-w-[92%] bg-[#0F1E3D] px-4 py-3 text-white sm:max-w-[80%] dark:bg-blue-600'
                          : 'w-full max-w-full overflow-hidden border border-slate-200/90 bg-slate-50/55 px-4 py-4 text-slate-900 sm:max-w-[92%] sm:px-6 sm:py-5 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-100'
                      }`}
                    >
                      {imgSrc && (
                        <div className="mb-3 overflow-hidden rounded-xl border border-white/15 bg-slate-950/20">
                          <img
                            src={imgSrc}
                            alt="Uploaded study snapshot"
                            className="max-h-64 w-auto object-contain"
                          />
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed select-text">
                          {msg.content}
                        </p>
                      ) : (
                        <>
                          <AcademicContentRenderer content={msg.content} collapsibleSections />
                          {(() => {
                            const messageVisuals = extractMessageVisualAids(msg);
                            if (messageVisuals.length === 0) return null;
                            return (
                              <div className="mt-4 w-full space-y-4">
                                {messageVisuals.map((vis, vIdx) => (
                                  <SummaryVisualBlock
                                    key={`${msg.id}-visual-${vIdx}`}
                                    visual={toSummaryVisualAid(vis, `chat-visual-${msg.id}-${vIdx}`)}
                                  />
                                ))}
                              </div>
                            );
                          })()}
                          {(() => {
                            const ragInfo = messageRagById[msg.id];
                            if (!ragInfo) return null;
                            if (ragInfo.sources.length > 0) {
                              return (
                                <div className="mt-4 max-w-[74ch] border-t border-slate-200/80 pt-3 dark:border-slate-800">
                                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                                    <span>Study Material References</span>
                                  </p>
                                  <div className="space-y-1.5">
                                    {ragInfo.sources.map((src, sIdx) => {
                                      const srcKey = `${msg.id}-${src.documentId}-${src.chunkPosition}-${sIdx}`;
                                      const isExpanded = expandedSourceKey === srcKey;
                                      return (
                                        <div
                                          key={srcKey}
                                          className="rounded-lg border border-slate-200/90 bg-white/80 dark:border-slate-800 dark:bg-slate-950/45"
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedSourceKey(isExpanded ? null : srcKey)
                                            }
                                            aria-expanded={isExpanded}
                                            className="flex min-h-9 w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                                          >
                                            <span className="flex min-w-0 items-center gap-2 text-slate-800 dark:text-slate-200">
                                              <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                                              <span className="truncate font-medium">
                                                {src.documentTitle}
                                              </span>
                                            </span>
                                            <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                              {src.pageNumber !== null ? `Page ${src.pageNumber}` : 'Excerpt'}
                                              {isExpanded ? (
                                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                              ) : (
                                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                              )}
                                            </span>
                                          </button>
                                          {isExpanded && (
                                            <div className="border-t border-slate-200/80 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300">
                                              {stripUnsupportedDisplaySymbols(src.excerpt)}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            }
                            if ((ragInfo.ragMeta?.searchedDocumentsCount ?? 0) > 0) {
                              return (
                                <p className="mt-4 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                  General academic knowledge · No matching excerpt found in your uploaded study materials
                                </p>
                              );
                            }
                            return null;
                          })()}
                        </>
                      )}
                    </div>

                    {!isUser && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-0.5 select-none">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(exportingPdfId)}
                          onClick={() => void handleExportChatPdf(msg.id)}
                          className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          {exportingPdfId === msg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Save PDF</span>
                        </button>

                        {/* Spoken AI Response Controls (Text-to-Speech) */}
                        {isSpeakingThisMessage ? (
                          <>
                            <button
                              type="button"
                              onClick={() => speechPlayback.pause()}
                              aria-label="Pause spoken response"
                              className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 transition-colors hover:bg-blue-100 dark:border-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300"
                            >
                              <Pause className="h-3 w-3" aria-hidden="true" />
                              <span>Pause</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => speechPlayback.stop()}
                              aria-label="Stop spoken response"
                              className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>Stop</span>
                            </button>
                          </>
                        ) : isPausedThisMessage ? (
                          <>
                            <button
                              type="button"
                              onClick={() => speechPlayback.resume()}
                              aria-label="Resume spoken response"
                              className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 transition-colors hover:bg-blue-100 dark:border-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300"
                            >
                              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                              <span>Resume</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => speechPlayback.stop()}
                              aria-label="Stop spoken response"
                              className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>Stop</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => speechPlayback.playMessage(msg.id, msg.content)}
                            aria-label="Listen to response aloud"
                            className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-600 dark:hover:bg-slate-800 dark:hover:text-cyan-300"
                          >
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                            <span>Listen</span>
                          </button>
                        )}

                        {isLatestAssistant && (
                          <>
                            <span className="hidden text-slate-300 sm:inline dark:text-slate-700">·</span>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() =>
                                sendMessage({
                                  overrideText:
                                    'Summarize your previous explanation into a much shorter version with just the key points.',
                                  explanationStyle: 'shorter',
                                })
                              }
                              className="min-h-9 sm:min-h-7 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Make Shorter
                            </button>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() =>
                                sendMessage({
                                  overrideText:
                                    'Re-explain your previous answer in much simpler, beginner-friendly terms with a clear analogy.',
                                  explanationStyle: 'simpler',
                                })
                              }
                              className="min-h-9 sm:min-h-7 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Explain Simpler
                            </button>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() =>
                                sendMessage({
                                  overrideText:
                                    'Expand your previous explanation with deeper academic detail, mechanisms, and concrete examples.',
                                  explanationStyle: 'detailed',
                                })
                              }
                              className="min-h-9 sm:min-h-7 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              More Detailed
                            </button>
                            {activeSessionImage && (
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() => onSendImageToTutor(activeSessionImage)}
                                className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300"
                              >
                                <GraduationCap className="h-3 w-3" />
                                <span>Open in AI Tutor</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-start" role="status" aria-live="polite">
                  <div className="inline-flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 select-none dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                    <span>
                      {loadingStage === 'preparing' || elapsedSeconds >= 5
                        ? elapsedSeconds >= 12
                          ? `Preparing your answer (${elapsedSeconds}s)...`
                          : 'Preparing your answer...'
                        : loadingStage === 'processing' || elapsedSeconds >= 2
                          ? 'Processing...'
                          : 'Understanding your question...'}
                    </span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <div className="border-t border-slate-200 bg-white px-3.5 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800 dark:bg-[#0D162B]">
          {docUploadBusy && (
            <div className="mb-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-blue-700 dark:text-cyan-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {docUploadStage === 'uploading'
                    ? 'Uploading study file...'
                    : 'Extracting study content...'}
                </span>
                <span className="font-mono tabular-nums">{docUploadProgress}%</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-cyan-400"
                  style={{ width: `${docUploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {cloudSyncNotice && (
            <div
              role="status"
              className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-500 pl-3 py-0.5 text-xs text-amber-800 dark:border-amber-400 dark:text-amber-200"
            >
              <div className="flex min-w-0 items-center gap-2">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="break-words">{cloudSyncNotice}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pendingCloudMaterial && (
                  <button
                    type="button"
                    disabled={retryingCloudSync}
                    onClick={() => void handleRetryCloudMaterialSync()}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <RefreshCw className={`h-3 w-3 ${retryingCloudSync ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span>{retryingCloudSync ? 'Syncing...' : 'Retry Cloud Save'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCloudSyncNotice(null)}
                  aria-label="Dismiss sync notice"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-2.5 flex items-center justify-between gap-2 border-l-2 border-rose-500 pl-3 py-0.5 text-xs text-rose-700 dark:border-rose-400 dark:text-rose-300"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="break-words">{error}</span>
                {docUploadError === error && lastFailedDocFile && (
                  <button
                    type="button"
                    onClick={() => handleDocumentFileChosen(lastFailedDocFile)}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold underline hover:no-underline"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDocUploadError(null);
                }}
                aria-label="Dismiss error"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {previewAttachment && (
            <SnapAttachmentPreview
              attachment={previewAttachment}
              isPersistedContext={!pendingImage && Boolean(activeSessionImage)}
              disabled={sending}
              onReplace={(next) => setPendingImage(next)}
              onRemove={() => {
                const hadPersisted = Boolean(activeSessionImage);
                setPendingImage(null);
                setActiveSessionImage(null);
                if (hadPersisted && user && isSupabaseConfigured && activeSessionId) {
                  updateAiSession(user.id, activeSessionId, {
                    active_image_path: null,
                    active_image_mime: null,
                  }).catch(() => {});
                  setSessions((prev) =>
                    prev.map((s) =>
                      s.id === activeSessionId
                        ? { ...s, active_image_path: null, active_image_mime: null }
                        : s
                    )
                  );
                }
              }}
              onQuickAction={(action, defaultPrompt) =>
                sendMessage({ overrideText: defaultPrompt, imageAction: action })
              }
              onError={(msg) => setError(msg)}
              showTutorHandoff
              onHandoffToTutor={() => onSendImageToTutor(previewAttachment)}
            />
          )}

          {isListening && (
            <div
              role="status"
              aria-live="polite"
              className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-950 select-none dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-100"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                </span>
                <span className="font-semibold">
                  Listening… Speak your question (you can edit before sending)
                </span>
                {interimTranscript && (
                  <span className="hidden truncate text-[11px] italic text-rose-700 sm:inline dark:text-rose-300">
                    “{interimTranscript}”
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={stopListening}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rose-700"
                >
                  <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  onClick={cancelListening}
                  className="inline-flex min-h-9 items-center rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/60"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-1.5 px-0.5 lg:hidden">
            <div />
            <button
              type="button"
              onClick={() => setHistorySidebarOpen((prev) => !prev)}
              className="text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              History
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="order-2 flex items-center justify-between gap-2 sm:order-1 sm:justify-start">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={sending || docUploadBusy}
                  onClick={() => docFileInputRef.current?.click()}
                  aria-label="Upload PDF or study file"
                  title="Upload PDF, image, or TXT/MD file"
                  className="inline-flex h-11 min-w-11 sm:h-10 sm:min-w-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 select-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {docUploadBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">PDF</span>
                </button>

                <SnapTriggerButtons
                  disabled={sending}
                  onImageSelected={(att) => {
                    setPendingImage(att);
                    setError(null);
                  }}
                  onError={(msg) => setError(msg)}
                />

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    setError(null);
                    if (isListening) {
                      stopListening();
                    } else {
                      startListening();
                    }
                  }}
                  aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                  aria-pressed={isListening}
                  title={isListening ? 'Stop voice recording' : 'Ask a question by voice'}
                  className={`inline-flex h-11 min-w-11 sm:h-10 sm:min-w-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 select-none ${
                    isListening
                      ? 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Mic
                    className={`h-4 w-4 ${
                      isListening
                        ? 'animate-pulse text-rose-600 dark:text-rose-400'
                        : 'text-blue-600 dark:text-cyan-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">{isListening ? 'Stop' : 'Voice'}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={sending || (!inputText.trim() && !pendingImage)}
                onClick={() => sendMessage()}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#0F1E3D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:cursor-not-allowed disabled:opacity-50 select-none sm:hidden dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Send</span>
              </button>
            </div>

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder={
                previewAttachment
                  ? 'Ask a specific question about this photo or click an Image Action above...'
                  : 'Ask an academic question, paste a problem, or use the mic to dictate...'
              }
              className="order-1 min-h-11 max-h-36 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-hidden select-text sm:order-2 sm:flex-1 dark:border-slate-700 dark:bg-slate-900/80 dark:text-white dark:focus:border-cyan-500 dark:focus:bg-slate-900"
            />

            <button
              type="button"
              disabled={sending || (!inputText.trim() && !pendingImage)}
              onClick={() => sendMessage()}
              className="hidden sm:order-3 sm:inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0F1E3D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:cursor-not-allowed disabled:opacity-50 select-none dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Send</span>
            </button>
          </div>
        </div>
      </section>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete chat conversation?"
        itemName={deleteTarget?.title}
        description="This permanently deletes this conversation and all saved messages from your Academic History. This action cannot be undone."
        busy={deletingSession}
        error={error}
        onConfirm={confirmDeleteSession}
        onCancel={() => {
          setDeleteTarget(null);
          setError(null);
        }}
      />
    </div>
  );
}
