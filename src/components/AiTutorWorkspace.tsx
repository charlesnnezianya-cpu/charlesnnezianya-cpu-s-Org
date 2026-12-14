import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  GraduationCap,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Paperclip,
  PlusCircle,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  copyTextToClipboard,
  fetchWithRetry,
  formatClientApiError,
  sanitizeUserErrorMessage,
} from '../lib/apiClient';
import {
  inferMaterialMimeType,
  uploadAndExtractMaterialFile,
  validateMaterialFile,
} from '../lib/materialUpload';
import { exportTutorToPdf } from '../lib/pdfExport';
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
  ChatRetrievedSource,
  EducationalVisualAid,
  ImageActionType,
  SnapImageAttachment,
  StudyMaterialRecord,
  StudySummaryRecord,
  TutorMode,
  TutorRagMeta,
} from '../types/brainstine';
import { hasSubjectVisualMatch } from '../lib/educationalVisuals';
import {
  extractMessageVisualAids,
  migrateCachedMessageVisuals,
  rehydrateMessagesWithCachedVisuals,
  saveMessageVisualsToCache,
  toSummaryVisualAid,
} from '../lib/visualAidMapper';
import { AcademicContentRenderer } from './AcademicContentRenderer';
import { SummaryVisualBlock } from './SummaryVisualBlock';
import { notifyTutorReply } from '../lib/pushNotifications';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import {
  compressImageFile,
  SnapAttachmentPreview,
  SnapTriggerButtons,
} from './SnapPhotoControl';
import { SubjectVisualBanner } from './SubjectVisualBanner';
import tutorHeroImage from '../assets/images/ai_tutor_university_teacher_1795861207634.jpg';

const TUTOR_VISUALS_CACHE_KEY = 'brainstine_tutor_visuals_v1';

interface AiTutorWorkspaceProps {
  materials: StudyMaterialRecord[];
  summaries: StudySummaryRecord[];
  geminiConfigured: boolean;
  initialSessionId?: string | null;
  onConsumeInitialSession?: () => void;
  incomingImage?: SnapImageAttachment | null;
  onConsumeIncomingImage?: () => void;
  onMaterialAdded?: (material: StudyMaterialRecord) => void;
  onActivityRecorded: () => void;
}

const TUTOR_MODES: { id: TutorMode; label: string; description: string }[] = [
  {
    id: 'beginner',
    label: 'Beginner Mode',
    description: 'Everyday language, analogies, and foundational steps',
  },
  {
    id: 'standard',
    label: 'Standard Mode',
    description: 'Clear university-level explanations and guided checks',
  },
  {
    id: 'advanced',
    label: 'Advanced Mode',
    description: 'Formal derivations, mechanisms, and deep synthesis',
  },
];

const INTERACTIVE_TUTOR_PROMPTS: { label: string; command: string }[] = [
  {
    label: 'Start guided lesson',
    command: 'Start a full guided lesson on this topic from the beginning using clear steps.',
  },
  {
    label: 'Continue lesson',
    command: 'Continue our lesson seamlessly from where we stopped and teach the next step.',
  },
  {
    label: 'Explain like a beginner',
    command: 'Explain this like I am a complete beginner using a simple analogy.',
  },
  {
    label: 'Give another example',
    command: 'Give me another concrete example to illustrate this concept.',
  },
  {
    label: 'Explain that step again',
    command: 'Explain that previous step again more clearly before we move on.',
  },
  {
    label: 'Test my understanding',
    command: 'Ask me a practice question to test my understanding of what we just covered.',
  },
  {
    label: 'Summarize lesson',
    command: 'Summarize what we have covered so far with key points and terms.',
  },
  {
    label: 'Make it easier',
    command: 'Break this down into smaller, easier pieces.',
  },
  {
    label: 'Next level',
    command: 'Take me to the next level and teach the next concept in sequence.',
  },
];

export function AiTutorWorkspace({
  materials,
  summaries,
  geminiConfigured,
  initialSessionId,
  onConsumeInitialSession,
  incomingImage,
  onConsumeIncomingImage,
  onMaterialAdded,
  onActivityRecorded,
}: AiTutorWorkspaceProps) {
  const { user } = useAuth();

  const [sessions, setSessions] = useState<AiSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageRecord[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [tutorMode, setTutorMode] = useState<TutorMode>('standard');
  const [currentTopic, setCurrentTopic] = useState('');
  const [subjectArea, setSubjectArea] = useState('Personal Guided Study');
  const [tutorStep, setTutorStep] = useState(1);
  const [stageLabel, setStageLabel] = useState('Ready to begin');

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingStage, setLoadingStage] = useState<'understanding' | 'processing' | 'preparing'>('understanding');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiSessionRecord | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);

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

  const [pendingImage, setPendingImage] = useState<SnapImageAttachment | null>(null);
  const [activeSessionImage, setActiveSessionImage] = useState<SnapImageAttachment | null>(null);
  const [signedImageUrls, setSignedImageUrls] = useState<Record<string, string>>({});
  const [messageRagById, setMessageRagById] = useState<
    Record<string, { sources: ChatRetrievedSource[]; ragMeta?: TutorRagMeta }>
  >({});
  const [expandedSourceKey, setExpandedSourceKey] = useState<string | null>(null);
  const [heroImageError, setHeroImageError] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [visualGenConfigured, setVisualGenConfigured] = useState(false);
  const [generatingVisualForId, setGeneratingVisualForId] = useState<string | null>(null);
  const [generatedVisualsByMsgId, setGeneratedVisualsByMsgId] = useState<
    Record<string, { imageDataUrl: string; caption: string }>
  >({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionEpochRef = useRef(0);
  const pendingPersistRef = useRef<Promise<void> | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedDocPathRef = useRef<string | null>(null);
  const docUploadBufferRef = useRef<ArrayBuffer | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/visuals/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data && typeof data.configured === 'boolean') {
          setVisualGenConfigured(data.configured);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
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

  // Accept incoming image handed off from AI Chat ("Teach me this topic")
  useEffect(() => {
    if (incomingImage) {
      sessionEpochRef.current += 1;
      pendingPersistRef.current = null;
      abortControllerRef.current?.abort();
      inFlightRef.current = false;
      setSending(false);
      setLoadingStage('understanding');
      setActiveSessionId(null);
      setMessages([]);
      setCurrentTopic('');
      setTutorStep(1);
      setStageLabel('Image lesson ready');
      setPendingImage(incomingImage);
      setActiveSessionImage(null);
      onConsumeIncomingImage?.();
    }
  }, [incomingImage, onConsumeIncomingImage]);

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
      const list = await listAiSessions(user.id, 'tutor');
      setSessions(list);
    } catch (err) {
      console.warn('Could not load tutoring sessions:', err);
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

  const handleNewSession = () => {
    sessionEpochRef.current += 1;
    pendingPersistRef.current = null;
    abortControllerRef.current?.abort();
    inFlightRef.current = false;
    setSending(false);
    setLoadingStage('understanding');
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setSelectedMaterialId(null);
    setSelectedSummaryId(null);
    setContextPickerOpen(false);
    setMessages([]);
    setCurrentTopic('');
    setSubjectArea('Personal Guided Study');
    setTutorStep(1);
    setStageLabel('Ready to begin');
    setInputText('');
    setPendingImage(null);
    setActiveSessionImage(null);
    setMessageRagById({});
    setGeneratedVisualsByMsgId({});
    setExpandedSourceKey(null);
    setError(null);
    setHistoryOpen(false);
  };

  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const handleSelectSession = useCallback(async (session: AiSessionRecord) => {
    sessionEpochRef.current += 1;
    pendingPersistRef.current = null;
    abortControllerRef.current?.abort();
    inFlightRef.current = false;
    setSending(false);
    setLoadingStage('understanding');
    activeSessionIdRef.current = session.id;
    setActiveSessionId(session.id);
    setCurrentTopic(session.title);
    setSubjectArea(session.subject_area || 'Guided Study');
    setTutorMode(session.tutor_mode || 'standard');
    setTutorStep(session.tutor_step || 1);
    setStageLabel(session.tutor_stage_label || 'Guided Concept Exploration');
    setSelectedMaterialId(session.attached_material_id);
    setSelectedSummaryId(session.attached_summary_id);
    setPendingImage(null);
    setActiveSessionImage(null);
    setMessageRagById({});
    setGeneratedVisualsByMsgId({});
    setExpandedSourceKey(null);
    setError(null);
    setHistoryOpen(false);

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
      setMessages(rehydrateMessagesWithCachedVisuals(TUTOR_VISUALS_CACHE_KEY, loaded));
      if (restoredImage) {
        setActiveSessionImage(restoredImage);
      }
    } catch (err: unknown) {
      setError(sanitizeUserErrorMessage(err, 'loading your tutoring session'));
    } finally {
      setLoadingMessages(false);
    }
  }, [user]);

  useEffect(() => {
    if (!initialSessionId || loadingSessions) return;
    const match = sessions.find((s) => s.id === initialSessionId);
    if (match) {
      handleSelectSession(match);
    }
    onConsumeInitialSession?.();
  }, [initialSessionId, loadingSessions, sessions, handleSelectSession, onConsumeInitialSession]);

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
        handleNewSession();
      }
      setDeleteTarget(null);
      onActivityRecorded();
    } catch (err: unknown) {
      setError(sanitizeUserErrorMessage(err, 'deleting your tutoring session'));
    } finally {
      setDeletingSession(false);
    }
  };

  const handleModeChange = async (nextMode: TutorMode) => {
    setTutorMode(nextMode);
    if (user && isSupabaseConfigured && activeSessionId) {
      try {
        await updateAiSession(user.id, activeSessionId, {
          tutor_mode: nextMode,
        });
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSessionId ? { ...s, tutor_mode: nextMode } : s
          )
        );
      } catch (err) {
        console.warn('Could not persist tutor mode change:', err);
      }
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
        console.warn('Could not persist tutor session context attachment:', err);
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
          console.warn('Tutor document uploaded and attached locally; cloud sync deferred:', dbErr);
          setPendingCloudMaterial(attachedRecord);
          setCloudSyncNotice(
            'Your document was extracted and is active in AI Tutor, but cloud history saving failed.'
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
        )}. You can continue studying locally or retry.`
      );
    } finally {
      setRetryingCloudSync(false);
    }
  };

  const buildPdfImageSourcesForMessage = (msg: AiMessageRecord) => {
    const imgs: Array<{ url: string; caption?: string }> = [];
    const seen = new Set<string>();
    const uploadedSrc =
      msg.localPreviewUrl || (msg.image_path ? signedImageUrls[msg.image_path] : undefined);
    if (uploadedSrc) {
      imgs.push({ url: uploadedSrc, caption: 'Uploaded Study Image' });
      seen.add(uploadedSrc);
    }
    for (const vis of extractMessageVisualAids(msg)) {
      if (vis.imageUrl && !seen.has(vis.imageUrl)) {
        imgs.push({ url: vis.imageUrl, caption: vis.caption || vis.title });
        seen.add(vis.imageUrl);
      }
    }
    const genVis = generatedVisualsByMsgId[msg.id];
    if (genVis?.imageDataUrl && !seen.has(genVis.imageDataUrl)) {
      imgs.push({ url: genVis.imageDataUrl, caption: genVis.caption });
    }
    return imgs;
  };

  const handleExportTutorPdf = async (targetMsgId?: string) => {
    if (exportingPdfId || messages.length === 0) return;
    const lockId = targetMsgId || 'session';
    setExportingPdfId(lockId);
    try {
      const targetMessages = targetMsgId
        ? messages.filter((m) => m.id === targetMsgId)
        : messages;
      if (targetMessages.length === 0) return;

      await exportTutorToPdf({
        title: currentTopic || 'AI Tutor Lesson Notes',
        subjectArea,
        tutorMode,
        currentStep: tutorStep,
        documentTitle: activeDocumentContext?.title,
        messages: targetMessages.map((m) => ({
          role: m.role,
          content: m.content,
          knowledgeSource: messageRagById[m.id]?.ragMeta?.knowledgeSource,
          stageLabel:
            m.role === 'assistant'
              ? TUTOR_MODES.find((mode) => mode.id === (m.action_tag || tutorMode))?.label
              : undefined,
          sources: messageRagById[m.id]?.sources?.map((s) => ({
            documentTitle: s.documentTitle,
            pageNumber: s.pageNumber,
          })),
          imageSources: buildPdfImageSourcesForMessage(m),
        })),
      });
    } catch (err) {
      setError(sanitizeUserErrorMessage(err, 'generating your PDF notes'));
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleGenerateVisualForMessage = async (msg: AiMessageRecord) => {
    if (!visualGenConfigured || generatingVisualForId) return;
    setGeneratingVisualForId(msg.id);
    setError(null);
    try {
      const token = isSupabaseConfigured ? await getOptionalAccessToken() : null;
      const conceptSnippet = msg.content.replace(/[#>*_`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);
      const res = await fetchWithRetry(
        '/api/visuals/generate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            conceptTitle: currentTopic || 'Academic Concept',
            subjectDiscipline: subjectArea || 'Academic Studies',
            prompt: `Clear educational illustration for: ${currentTopic || subjectArea}. Context: ${conceptSnippet}`,
            aspectRatio: '16:9',
          }),
        },
        { contextAction: 'generating a study visual', timeoutMs: 45000 }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not generate a visual aid right now.');
      }
      const data = (await res.json()) as { imageDataUrl?: string };
      if (data.imageDataUrl) {
        const captionText = `Study visual: ${currentTopic || subjectArea}`;
        const createdAid: EducationalVisualAid = {
          title: currentTopic || subjectArea || 'Study Visual',
          caption: captionText,
          visualType: 'conceptual_diagram',
          labels: [],
          imageUrl: data.imageDataUrl,
          methodUsed: 'ai_generation',
          discipline: subjectArea || 'Academic Studies',
        };
        const mergedAids = [...extractMessageVisualAids(msg), createdAid];
        saveMessageVisualsToCache(TUTOR_VISUALS_CACHE_KEY, msg.id, mergedAids);
        setGeneratedVisualsByMsgId((prev) => ({
          ...prev,
          [msg.id]: {
            imageDataUrl: data.imageDataUrl!,
            caption: captionText,
          },
        }));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? { ...m, visualAid: mergedAids[0] ?? null, visualAids: mergedAids }
              : m
          )
        );
      }
    } catch (err) {
      setError(sanitizeUserErrorMessage(err, 'generating a visual aid'));
    } finally {
      setGeneratingVisualForId(null);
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

  const sendTutorTurn = async (options?: {
    overrideText?: string;
    quickAction?: string;
    imageAction?: ImageActionType;
    overrideMode?: TutorMode;
  }) => {
    if (inFlightRef.current) return;

    const cleanText = (options?.overrideText ?? inputText).trim();
    const effectiveMode = options?.overrideMode ?? tutorMode;
    const imageToSend = pendingImage || activeSessionImage;

    if (!cleanText && !options?.quickAction && !pendingImage && !options?.imageAction) {
      setError('Enter a topic, answer, or attach a study photo to continue tutoring.');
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
      options?.quickAction ||
      'Teach me the topic shown in this image step by step.';

    const tempUserId = `local-tutor-user-${Date.now()}`;
    const tempUserMsg: AiMessageRecord = {
      id: tempUserId,
      session_id: activeSessionIdRef.current || 'local',
      user_id: user?.id || 'local',
      role: 'user',
      content: displayUserContent,
      image_path: null,
      image_mime: outgoingImage?.mimeType || null,
      action_tag: options?.imageAction || options?.quickAction || null,
      created_at: new Date().toISOString(),
      localPreviewUrl: outgoingImage?.previewUrl,
    };

    const historyForApi = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, tempUserMsg]);

    let latestSources: ChatRetrievedSource[] = [];
    let latestRagMeta: TutorRagMeta | undefined;

    try {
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
        topicTitle?: string;
        subjectArea?: string;
        currentStageLabel?: string;
        advanceStep?: boolean;
        sources?: ChatRetrievedSource[];
        ragMeta?: TutorRagMeta;
        visualAid?: AiMessageRecord['visualAid'];
        visualAids?: AiMessageRecord['visualAids'];
      }>({
        url: '/api/ai/tutor/stream',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        body: {
          message: cleanText,
          history: historyForApi,
          tutorMode: effectiveMode,
          currentTopic: currentTopic || undefined,
          currentStep: tutorStep,
          quickAction: options?.quickAction,
          documentContext: activeDocumentContext,
          attachedDocumentId:
            (!isLocalAttachment ? selectedMaterialId : null) || selectedSummaryId || null,
          userId: user?.id || null,
          image: imageToSend
            ? { data: imageToSend.base64, mimeType: imageToSend.mimeType }
            : null,
          imageAction: options?.imageAction,
        },
        signal: controller.signal,
        idleTimeoutMs: 75000,
        fallbackErrorMessage:
          'Unable to get a response from Personal AI Tutor. Your message has been preserved—please try again.',
        contextAction: 'contacting Personal AI Tutor',
        onSources: (payload) => {
          const incomingSources = Array.isArray(payload.sources)
            ? (payload.sources as ChatRetrievedSource[])
            : [];
          const incomingMeta = payload.ragMeta as TutorRagMeta | undefined;
          latestSources = incomingSources;
          latestRagMeta = incomingMeta;
          setLoadingStage((prev) => (prev === 'preparing' ? prev : 'processing'));
        },
        onChunk: () => {
          setLoadingStage('preparing');
        },
      });

      if (controller.signal.aborted || sessionEpochRef.current !== turnEpoch) {
        return;
      }

      const finalSources = Array.isArray(data.sources) ? data.sources : latestSources;
      const finalRagMeta = data.ragMeta ?? latestRagMeta;

      const replyText = String(data.reply || '')
        .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
        .replace(/<thought\b[^>]*>[\s\S]*?<\/thought>/gi, '')
        .replace(/\[\[TUTOR_META:[\s\S]*$/gi, '')
        .trim();

      const nextTopic: string = data.topicTitle || currentTopic || 'Tutoring Session';
      const nextArea: string = data.subjectArea || subjectArea || 'General Studies';
      const nextStage: string = data.currentStageLabel || 'Guided Concept Exploration';
      const nextStep = data.advanceStep && !isFirstTurn ? tutorStep + 1 : tutorStep;

      setCurrentTopic(nextTopic);
      setSubjectArea(nextArea);
      setStageLabel(nextStage);
      setTutorStep(nextStep);

      const sessionSnapshotId = activeSessionIdRef.current;
      const finalAssistantId = `tutor-ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const visualAidsPayload = extractMessageVisualAids(data);
      saveMessageVisualsToCache(TUTOR_VISUALS_CACHE_KEY, finalAssistantId, visualAidsPayload);
      const finalAssistantMsg: AiMessageRecord = {
        id: finalAssistantId,
        session_id: sessionSnapshotId || 'local',
        user_id: user?.id || 'local',
        role: 'assistant',
        content: replyText,
        image_path: null,
        image_mime: null,
        action_tag: effectiveMode,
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

      if (replyText) {
        notifyTutorReply(replyText, sessionSnapshotId || undefined);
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
                console.warn('Optional tutor image upload failed:', uploadErr);
              }
            }

            if (!resolvedSessionId) {
              const persistMaterialId =
                selectedMaterialId && !selectedMaterialId.startsWith('local-doc-')
                  ? selectedMaterialId
                  : null;
              const created = await createAiSession({
                userId: user.id,
                sessionType: 'tutor',
                title: nextTopic,
                subjectArea: nextArea,
                tutorMode: effectiveMode,
                tutorStep: nextStep,
                tutorStageLabel: nextStage,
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
              await updateAiSession(user.id, resolvedSessionId, {
                title: nextTopic,
                subject_area: nextArea,
                tutor_mode: effectiveMode,
                tutor_step: nextStep,
                tutor_stage_label: nextStage,
                ...(uploadedImagePath
                  ? {
                      active_image_path: uploadedImagePath,
                      active_image_mime: outgoingImage?.mimeType || null,
                    }
                  : {}),
              });
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === resolvedSessionId
                    ? {
                        ...s,
                        title: nextTopic,
                        subject_area: nextArea,
                        tutor_mode: effectiveMode,
                        tutor_step: nextStep,
                        tutor_stage_label: nextStage,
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
                actionTag: options?.imageAction || options?.quickAction || null,
              }),
              createAiMessage({
                sessionId: resolvedSessionId,
                userId: user.id,
                role: 'assistant',
                content: replyText,
                actionTag: effectiveMode,
              }),
            ]);

            if (isFirstTurn) {
              await recordStudyActivity({
                userId: user.id,
                activityType: 'tutor',
                title: `Tutor: ${nextTopic}`,
                detail: `${nextArea} · ${effectiveMode} mode`,
                materialType: outgoingImage ? 'image' : 'text',
              });
              onActivityRecorded();
            }

            const persistedAids = migrateCachedMessageVisuals(
              TUTOR_VISUALS_CACHE_KEY,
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
              setGeneratedVisualsByMsgId((prev) => {
                const existing = prev[finalAssistantId];
                if (!existing) return prev;
                const next = { ...prev };
                delete next[finalAssistantId];
                next[savedAssistantMsg.id] = existing;
                return next;
              });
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
                `Lesson step generated, but could not save to your history right now: ${sanitizeUserErrorMessage(
                  persistErr,
                  'saving your tutoring progress'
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
      setError(formatClientApiError(err, 'contacting Personal AI Tutor'));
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
        sendTutorTurn();
      }
    }
  };

  const previewAttachment = pendingImage || activeSessionImage;
  const maxStepDisplay = Math.max(5, tutorStep);

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-10.75rem)] lg:flex-row">
      {/* Left Tutoring Sessions Sidebar */}
      <aside
        className={`${
          historyOpen ? 'block' : 'hidden'
        } w-full shrink-0 flex-col rounded-2xl border border-slate-200 bg-white lg:flex lg:w-72 dark:border-slate-800 dark:bg-[#0D162B]`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 select-none dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GraduationCap
              className="h-4 w-4 text-blue-600 dark:text-cyan-400"
              aria-hidden="true"
            />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Tutoring Sessions
            </h2>
          </div>
          <button
            type="button"
            onClick={handleNewSession}
            className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-lg bg-[#0F1E3D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192F5D] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="max-h-64 flex-1 overflow-y-auto p-2.5 lg:max-h-none">
          {!isSupabaseConfigured ? (
            <p className="p-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Active locally. Sign in when cloud sync is enabled to save tutoring progress and reopen past lessons.
            </p>
          ) : loadingSessions ? (
            <div className="space-y-2 p-2">
              <div className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : sessions.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <GraduationCap className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Your step-by-step tutoring sessions will appear here.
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
                        Step {session.tutor_step} · {(TUTOR_MODES.find((m) => m.id === (session.tutor_mode || 'standard'))?.label || 'Standard').replace(' Mode', '')} · {session.subject_area}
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

      {/* Main Structured Tutoring Workspace */}
      <section className="flex min-h-[480px] sm:min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-2xl border-0 sm:border border-slate-200 bg-[#081124] lg:bg-white dark:border-slate-800 dark:bg-[#0D162B] -mx-3.5 sm:mx-0">
        {/* Tutor Progress & Mode Header - Hidden on mobile viewports as requested */}
        <header className="hidden lg:block border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5 select-none dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((prev) => !prev)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sessions</span>
                </button>
                <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                  {currentTopic || 'Personal AI Tutor'}
                </h1>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                {subjectArea} · {stageLabel}
                {activeDocumentContext ? ` · Source: "${activeDocumentContext.title}"` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Attach Reference Material/Summary */}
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
                  <span>{activeDocumentContext ? 'Material Linked' : 'PDF / Material'}</span>
                </button>

                {contextPickerOpen && (
                  <div className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2.5rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-[#0B1325]">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Teach From Study Material
                      </p>
                      <button
                        type="button"
                        onClick={() => setContextPickerOpen(false)}
                        aria-label="Close material picker"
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
                              <BookOpen className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{s.title}</span>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Learning Mode Switcher */}
              <div
                className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-slate-900"
                role="group"
                aria-label="Tutor learning mode"
              >
                {TUTOR_MODES.map((m) => {
                  const active = tutorMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.description}
                      onClick={() => handleModeChange(m.id)}
                      className={`min-h-9 sm:min-h-7 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#0F1E3D] text-white dark:bg-blue-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {m.label.replace(' Mode', '')}
                    </button>
                  );
                })}
              </div>

              {messages.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(exportingPdfId)}
                  onClick={() => void handleExportTutorPdf()}
                  title="Download full tutoring lesson as PDF"
                  className="inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {exportingPdfId === 'session' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Export PDF</span>
                </button>
              )}
            </div>
          </div>

          {/* Step-by-Step Progress Strip */}
          {messages.length > 0 && (
            <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-cyan-400">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="font-mono tabular-nums">Step {tutorStep}</span>
              </div>
              <div className="flex flex-1 items-center gap-1.5">
                {Array.from({ length: maxStepDisplay }, (_, i) => i + 1).map((stepNum) => (
                  <div
                    key={stepNum}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      stepNum <= tutorStep
                        ? 'bg-blue-600 dark:bg-cyan-400'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                {TUTOR_MODES.find((m) => m.id === tutorMode)?.label}
              </span>
            </div>
          )}
        </header>

        <input
          ref={docFileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md"
          onChange={(e) => {
            void handleDocumentFileChosen(e.target.files?.[0] || null);
          }}
          className="sr-only"
          aria-label="Upload PDF or study document for AI tutor"
        />

        {!geminiConfigured && (
          <div className="mx-3.5 sm:mx-5 mt-3.5 flex items-start gap-2.5 border-l-2 border-amber-500 pl-3 py-1 text-xs text-amber-800 dark:border-amber-400 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div>
              <p className="font-semibold">Personal AI Tutor Temporarily Unavailable</p>
              <p className="mt-0.5">
                Live guided tutoring sessions are temporarily unavailable right now. Please try
                again shortly.
              </p>
            </div>
          </div>
        )}

        {/* Lesson Thread */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-5 sm:py-5">
          {/* Mobile Learning-Level Buttons moved upward to top left */}
          <div className="mb-3 flex items-center justify-start lg:hidden">
            <div
              className="inline-flex rounded-xl border border-slate-700 bg-slate-900/80 p-0.5"
              role="group"
              aria-label="Tutor learning mode"
            >
              {TUTOR_MODES.map((m) => {
                const active = tutorMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.description}
                    onClick={() => handleModeChange(m.id)}
                    className={`min-h-9 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.label.replace(' Mode', '')}
                  </button>
                );
              })}
            </div>
          </div>

          {loadingMessages ? (
            <div className="flex h-full items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center py-2 text-center sm:py-6">
              <figure className="w-full overflow-hidden rounded-none sm:rounded-2xl border-x-0 sm:border border-slate-200/90 bg-slate-100 shadow-sm dark:border-slate-800 dark:bg-slate-900 -mx-3.5 sm:mx-0">
                {!heroImageError ? (
                  <img
                    src={tutorHeroImage}
                    alt="University professor teaching beside a classroom chalkboard filled with academic equations"
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageError(true)}
                    className="aspect-video max-h-48 sm:max-h-72 lg:max-h-80 w-full object-cover object-[center_22%]"
                  />
                ) : (
                  <div className="flex aspect-video max-h-48 sm:max-h-72 lg:max-h-80 w-full flex-col items-center justify-center bg-gradient-to-br from-[#0F1E3D] via-[#1B3363] to-[#0B1730] p-6 text-white">
                    <GraduationCap className="h-9 w-9 text-sky-300" aria-hidden="true" />
                    <p className="mt-2 font-display text-sm font-semibold text-white">
                      Personal AI Tutor
                    </p>
                  </div>
                )}
              </figure>
              <h3 className="mt-4 sm:mt-5 font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                Personal AI Tutor
              </h3>
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-200 sm:text-sm dark:text-slate-300">
                Type any topic, concept, or question below. Your AI tutor will guide you step-by-step through clear explanations and structured lessons.
              </p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {hasSubjectVisualMatch(`${subjectArea} ${currentTopic}`) && (
                <SubjectVisualBanner
                  subjectHint={`${subjectArea} ${currentTopic}`}
                  fallbackKey="tutor"
                  variant="compact"
                  title={currentTopic || subjectArea}
                  subtitle={`${TUTOR_MODES.find((m) => m.id === tutorMode)?.label || 'Guided'} · Step ${tutorStep}`}
                />
              )}
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const imgSrc =
                  msg.localPreviewUrl ||
                  (msg.image_path ? signedImageUrls[msg.image_path] : undefined);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`min-w-0 rounded-2xl px-3.5 py-3 sm:px-5 sm:py-4 ${
                        isUser
                          ? 'max-w-[92%] bg-[#0F1E3D] text-white sm:max-w-[80%] dark:bg-blue-600'
                          : 'w-full max-w-full overflow-hidden border border-slate-200 bg-slate-50/70 text-slate-900 sm:max-w-[90%] dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-100'
                      }`}
                    >
                      {!isUser && (
                        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 select-none dark:text-cyan-400">
                          <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Brainstine Tutor ·{' '}
                            {TUTOR_MODES.find((m) => m.id === (msg.action_tag || tutorMode))?.label ||
                              'Guided Study'}
                          </span>
                        </div>
                      )}

                      {imgSrc && (
                        <div className="mb-2.5 overflow-hidden rounded-xl border border-white/15 bg-slate-950/20">
                          <img
                            src={imgSrc}
                            alt="Study material photo"
                            className="max-h-64 w-auto object-contain"
                          />
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed select-text">
                          {msg.content}
                        </p>
                      ) : (
                        <>
                          <AcademicContentRenderer content={msg.content} />
                          {(() => {
                            const messageVisuals = extractMessageVisualAids(msg);
                            const manualVisual = generatedVisualsByMsgId[msg.id];
                            const extraManual =
                              manualVisual?.imageDataUrl &&
                              !messageVisuals.some((v) => v.imageUrl === manualVisual.imageDataUrl)
                                ? {
                                    title: currentTopic || subjectArea || 'Study Visual',
                                    caption: manualVisual.caption,
                                    visualType: 'conceptual_diagram' as const,
                                    labels: [],
                                    imageUrl: manualVisual.imageDataUrl,
                                    methodUsed: 'ai_generation' as const,
                                    discipline: subjectArea || 'Academic Studies',
                                  }
                                : null;
                            const allVisuals = extraManual
                              ? [...messageVisuals, extraManual]
                              : messageVisuals;
                            if (allVisuals.length === 0) return null;
                            return (
                              <div className="mt-4 w-full space-y-4">
                                {allVisuals.map((vis, vIdx) => (
                                  <SummaryVisualBlock
                                    key={`${msg.id}-visual-${vIdx}`}
                                    visual={toSummaryVisualAid(vis, `tutor-visual-${msg.id}-${vIdx}`)}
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
                                <div className="mt-3 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                                  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                    <BookOpen className="h-3 w-3 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                                    <span>Study Material References</span>
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {ragInfo.sources.map((src, sIdx) => {
                                      const srcKey = `${msg.id}-${src.documentId}-${src.chunkPosition}-${sIdx}`;
                                      const isExpanded = expandedSourceKey === srcKey;
                                      return (
                                        <button
                                          key={srcKey}
                                          type="button"
                                          onClick={() =>
                                            setExpandedSourceKey(isExpanded ? null : srcKey)
                                          }
                                          className="inline-flex min-h-8 sm:min-h-7 items-center gap-1.5 rounded-lg border border-blue-200/80 bg-blue-50/70 px-2.5 py-1 text-left text-[11px] font-medium text-blue-900 transition-colors hover:bg-blue-100/80 dark:border-cyan-800/70 dark:bg-cyan-950/35 dark:text-cyan-200 dark:hover:bg-cyan-900/40"
                                        >
                                          <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                                          <span className="max-w-[14rem] truncate">
                                            {src.documentTitle}
                                          </span>
                                          {src.pageNumber !== null && (
                                            <span className="shrink-0 font-semibold">
                                              · Page {src.pageNumber}
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {ragInfo.sources.map((src, sIdx) => {
                                    const srcKey = `${msg.id}-${src.documentId}-${src.chunkPosition}-${sIdx}`;
                                    if (expandedSourceKey !== srcKey) return null;
                                    return (
                                      <div
                                        key={`${srcKey}-preview`}
                                        className="mt-2 rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300"
                                      >
                                        <p className="mb-1 text-[11px] font-semibold text-slate-900 dark:text-white">
                                          {src.documentTitle}
                                          {src.pageNumber !== null ? ` · Page ${src.pageNumber}` : ''}
                                        </p>
                                        <p className="italic">“{src.excerpt}”</p>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }
                            if ((ragInfo.ragMeta?.searchedDocumentsCount ?? 0) > 0) {
                              return (
                                <p className="mt-3 border-t border-slate-200/80 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-1 select-none">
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
                          onClick={() => void handleExportTutorPdf(msg.id)}
                          className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          {exportingPdfId === msg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Save PDF</span>
                        </button>
                        {visualGenConfigured && !generatedVisualsByMsgId[msg.id] && (
                          <button
                            type="button"
                            disabled={Boolean(generatingVisualForId)}
                            onClick={() => void handleGenerateVisualForMessage(msg)}
                            className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-blue-700 transition-colors hover:bg-blue-50 disabled:opacity-50 dark:text-cyan-300 dark:hover:bg-slate-800"
                          >
                            {generatingVisualForId === msg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Study Visual</span>
                          </button>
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

        {/* Bottom Interactive Prompts & Composer */}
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

          {/* Interactive Tutoring Controls */}
          <div className="mb-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 select-none sm:flex-wrap sm:overflow-visible sm:pb-0">
            {INTERACTIVE_TUTOR_PROMPTS.filter((item) =>
              messages.length === 0
                ? item.label === 'Start guided lesson' || item.label === 'Explain like a beginner'
                : true
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={sending}
                onClick={() => {
                  const typedTopic = inputText.trim();
                  if (
                    messages.length === 0 &&
                    !typedTopic &&
                    !activeDocumentContext &&
                    !pendingImage &&
                    !activeSessionImage
                  ) {
                    setError(
                      'Enter a topic below, link a study material, or pick a topic starter above to begin your guided lesson.'
                    );
                    return;
                  }

                  let overrideMode: TutorMode | undefined;
                  if (item.label === 'Explain like a beginner' || item.label === 'Make it easier') {
                    overrideMode = 'beginner';
                    handleModeChange('beginner');
                  } else if (item.label === 'Next level' && tutorMode === 'beginner') {
                    overrideMode = 'standard';
                    handleModeChange('standard');
                  }

                  let commandText = item.command;
                  if (messages.length === 0) {
                    if (typedTopic) {
                      commandText =
                        item.label === 'Explain like a beginner'
                          ? `Teach me ${typedTopic} like a complete beginner using a simple analogy.`
                          : `Start a full guided lesson on ${typedTopic} from the beginning using clear steps.`;
                      setInputText('');
                    } else if (activeDocumentContext) {
                      commandText =
                        item.label === 'Explain like a beginner'
                          ? `Teach me "${activeDocumentContext.title}" like a complete beginner using a simple analogy.`
                          : `Start a full guided lesson on "${activeDocumentContext.title}" from the beginning using clear steps.`;
                    }
                  }

                  sendTutorTurn({
                    overrideText: commandText,
                    quickAction: item.label,
                    overrideMode,
                  });
                }}
                className="min-h-10 sm:min-h-8 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-500 dark:hover:bg-slate-800 dark:hover:text-cyan-300"
              >
                {item.label}
              </button>
            ))}
          </div>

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
                sendTutorTurn({ overrideText: defaultPrompt, imageAction: action })
              }
              onError={(msg) => setError(msg)}
            />
          )}

          <div className="flex items-center justify-between mb-1.5 px-0.5 lg:hidden">
            <div />
            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className="text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              Sessions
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
              </div>

              <button
                type="button"
                disabled={sending || (!inputText.trim() && !pendingImage)}
                onClick={() => sendTutorTurn()}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#0F1E3D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:cursor-not-allowed disabled:opacity-50 select-none sm:hidden dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{messages.length === 0 ? 'Start Lesson' : 'Reply'}</span>
              </button>
            </div>

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Enter a topic you want to learn, or snap/upload a photo of a page or problem..."
              className="order-1 min-h-11 max-h-36 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-hidden select-text sm:order-2 sm:flex-1 dark:border-slate-700 dark:bg-slate-900/80 dark:text-white dark:focus:border-cyan-500 dark:focus:bg-slate-900"
            />

            <button
              type="button"
              disabled={sending || (!inputText.trim() && !pendingImage)}
              onClick={() => sendTutorTurn()}
              className="hidden sm:order-3 sm:inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0F1E3D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:cursor-not-allowed disabled:opacity-50 select-none dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{messages.length === 0 ? 'Start Lesson' : 'Reply'}</span>
            </button>
          </div>
        </div>
      </section>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete tutoring session?"
        itemName={deleteTarget?.title}
        description="This permanently removes this tutoring session and all lesson messages from your Academic History. This action cannot be undone."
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
