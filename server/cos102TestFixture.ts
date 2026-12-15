/**
 * Representative multi-page COS 102 Problem Solving academic fixture covering:
 * - Problem solving foundations (Routine vs Non-Routine problems)
 * - Seven-step sequential problem-solving methodology with multi-line step prose
 * - Algorithms vs Heuristics + 2-entity multi-criterion comparison table
 * - Solvable vs Unsolvable problems & problem-solving techniques
 * - Design representations (Flowcharts, Pseudocode, Decision Tables, Decision Trees)
 * - Late-document Python programming & binary number representation (//, **, %, ==, !=, <=, >=, 1110, 1111)
 */
export const COS_102_PROBLEM_SOLVING_DOC = `[Page 1]
COS 102: Problem Solving in Computing — Page 1
## Foundations of Problem Solving
Problem solving is defined as the systematic intellectual and computational process of formulating a problem, modeling constraints, and deriving an effective solution from an initial state to a desired goal state.
A routine problem is a recurring task whose solution follows an established formula, standard procedure, or previously learned pattern without requiring novel strategy design.
Unlike routine problems, non-routine problems lack a pre-existing formula and require analytical decomposition, creative abstraction, and structured search to uncover a valid solution.
Types of computational problem domains include optimization problems, decision problems, search problems, and simulation problems.

[Page 2]
COS 102: Problem Solving in Computing — Page 2
## Seven-Step Problem-Solving Process
Understanding how engineers tackle complex software tasks requires progressing sequentially through seven disciplined phases.
1. Identify the problem carefully by observing discrepancies between expected behavior and actual system outputs. Clear identification prevents solving an irrelevant symptom.
2. Define and represent the problem precisely by specifying known inputs, constraints, boundaries, and required deliverables.
3. Explore possible strategies by brainstorming alternative candidate approaches, analogies, and decomposition patterns.
4. Select the optimal strategy after evaluating time complexity, memory overhead, reliability, and maintainability trade-offs.
5. Implement the chosen solution cleanly using structured pseudocode, flowcharts, or modular executable code.
6. Test the implementation rigorously with normal inputs, boundary values, and adversarial edge cases to uncover hidden defects.
7. Evaluate and review the results against original requirements to verify correctness and document lessons learned for future maintenance.

[Page 3]
COS 102: Problem Solving in Computing — Page 3
## Algorithms, Heuristics, and Solvability
An algorithm is defined as a finite, unambiguous, step-by-step sequence of well-defined instructions that halts and guarantees an exact solution for every valid input.
A heuristic is defined as a pragmatic, experience-guided rule of thumb or shortcut strategy that produces acceptable solutions quickly when exact exhaustive search is computationally prohibitive.
Unlike an algorithm that guarantees mathematical optimality across valid inputs, a heuristic trades guaranteed exactness for speed in intractable problem spaces.
A solvable problem admits an effective decision procedure capable of terminating with the correct answer in finite time. Conversely, an unsolvable problem—such as Alan Turing's Halting Problem—cannot be solved by any general algorithm regardless of available computational power.

Table 1: Comparing Algorithms and Heuristics
| Criterion | Algorithms | Heuristics |
| --- | --- | --- |
| Guarantee | Guarantees exact and optimal output | Provides approximate satisfactory result |
| Computational Cost | High exponential cost on NP-hard inputs | Low polynomial runtime via pruning |
| Scope | Restricted to decidable structured problems | Applied to uncertain open-ended domains |
| Optimality | Provably exact when termination holds | No formal proof of global optimality |

[Page 4]
COS 102: Problem Solving in Computing — Page 4
## Problem-Solving Techniques and Design Representations
There are several core problem-solving techniques: divide and conquer, backtracking, dynamic programming, greedy selection, trial and error, brainstorming, working backward, pattern recognition, abstraction, reduction, simulation, exhaustive search, subgoal decomposition, and analogy mapping.
Divide and conquer splits a large problem into independent smaller subproblems, solves each recursively, and combines their partial results.
Dynamic programming stores solutions to overlapping subproblems in memory so redundant recomputations are eliminated.
Design representations communicate computational logic clearly before coding begins:
A flowchart is a graphical diagram that depicts execution control flow using standardized geometric symbols such as ovals for terminal start/stop, rectangles for processing actions, and diamonds for conditional branching decisions.
Advantages of flowcharts include intuitive visual communication of branching paths and straightforward logic verification before coding begins.
Disadvantages of flowcharts include tedious redrawing when complex algorithms change frequently and awkward representation of large nested iterations.
Pseudocode is a human-readable, structured English-like notation that expresses algorithmic control structures independently of strict compiler syntax rules.
Advantages of pseudocode include rapid editing with ordinary text editors and seamless translation into Python or C implementations.
Disadvantages of pseudocode include the lack of a uniform graphical standard and inability to visualize concurrent control branches at a glance.
Decision tables map combinations of multi-variable boolean conditions systematically onto corresponding output actions, whereas decision trees visualize nested branching outcomes hierarchically.

[Page 5]
COS 102: Problem Solving in Computing — Page 5
## Data Representation and Binary Logic
Digital computers store all numerical values, characters, and machine instructions internally using base-2 binary representation composed strictly of bits 0 and 1.
For example, the 4-bit binary number 1110 converts to decimal 14 because 8 + 4 + 2 + 0 = 14, and the binary literal 1111 converts to decimal 15.
Increasing the word width from 4 bits to 8 bits doubles the exponent capacity and dramatically expands the range of representable integers from 16 states to 256 states.

[Page 6]
COS 102: Problem Solving in Computing — Page 6
## Introduction to Python Operators and Control Flow
Python translates structured pseudocode directly into concise executable programs using clear arithmetic, relational, and logical operators.
In Python arithmetic, the floor division operator // divides two operands and truncates the fractional remainder toward negative infinity, returning an integer quotient; for example, 10 // 3 evaluates to 3.
The modulo operator % computes the exact integer remainder after division, so 10 % 3 evaluates to 1, while the exponentiation operator ** raises the left operand to the power of the right operand, so 2 ** 4 produces 16.
Relational comparison operators compare values to yield boolean True or False results: == tests equality, != tests inequality, <= tests less than or equal to, and >= tests greater than or equal to.
A while loop repeatedly executes an indented block as long as its boolean guard condition remains True, whereas a for loop iterates deterministically across items of a sequence or range.
`;
