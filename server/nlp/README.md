# NLP layer for MT

This folder holds the NLP pipeline that turns MT from a fixed reply list into a tutor that
answers from real course material. The same files run in the local Express server and in the
Cloudflare Worker, so there is one version of the logic.

## Which of the five repos in `NLP/` were used

| Repo | Use | Reason |
| --- | --- | --- |
| Cloudflare RAG example | **Used as the design** | Its flow (split text -> chunk -> embed -> retrieve -> generate with sources) matches this project's Workers + D1 setup. Its AI and Vectorize bindings are not enabled on this site, so the code here uses plain JavaScript and the existing database. |
| LangChain.js | Not installed | Only the recursive text splitter was useful. `preprocess.js` has a small splitter with the same behaviour and no dependency. |
| Transformers.js | Not installed | It runs in Node and browsers but not inside the bundled Worker. Model files are large and need a network download. `embeddings.js` keeps one `embed()` function, so a hosted model can replace it later. |
| Promptfoo | Not used | It is a separate test runner for LLM prompts. This app has no LLM provider yet, so there is nothing to evaluate with it. |
| Qdrant JS client | Not used | It needs a Qdrant server. Course chunks are few and already stored in SQLite/D1, so retrieval runs in memory. |

## Modules

- `preprocess.js` - clean text, split into sections, sentences and overlapping chunks, keywords.
- `intentClassifier.js` - rule-based intent label (explain, define, summarize, example, quiz,
  check_answer, study_guidance, clarify) with a confidence score and a clarify fallback.
- `embeddings.js` - local hashing vectoriser (384 values) and cosine similarity. No API key.
- `retriever.js` - scores chunks against a question and drops weak matches.
- `corpus.js` - builds chunks from the built-in curriculum and from the learner's own uploads.
  It also adds one overview entry per course (course name and real lesson titles).
- `tutor.js` - builds the reply, keeps every fact inside the retrieved text, and adapts the
  framing to the four metacognitive classes. For a check-answer message it pulls out the
  learner's own answer and compares its key words with the lesson sentence. It says
  "This is a word check, not a full grade", because word overlap cannot read meaning.
- `search.js` - library search. Finds lessons and courses in the learner's own view of the
  library with the same retriever.
- `chat.js` - request limits, ownership checks, weak-topic loading and a per-user rate limit.

## Endpoint

`POST /api/mt/chat` (signed in)

```json
{ "message": "Explain recursion with an example", "courseId": "python", "history": [] }
```

Response:

```json
{
  "reply": "...",
  "intent": "explain",
  "confidence": 0.5,
  "grounded": true,
  "sources": [{ "lessonId": "py-vars", "title": "Variables, numbers and types", "courseId": "python", "owner": "curriculum", "score": 0.42 }],
  "suggestions": ["Give me an example", "Quiz me on this"],
  "courseId": "python"
}
```

## Environment variables

None. The pipeline uses no external service, so there are no keys to set. It runs the same
on `npm run dev` and on the deployed Worker.

## Where NLP is used

- MT chat: `POST /api/mt/chat`.
- Top bar search: `POST /api/library/search`. It searches every built-in course and the
  learner's own uploads, and returns a lesson or a course with a snippet.
- Study material notes search on the course page: same word stems and ranking, in the browser.

## Matching order

1. Search the learner's current course (and their own uploads).
2. If nothing matches, search every built-in course and the learner's own uploads. A lesson
   from another course is labelled with that course name, for example "the Data Structures &
   Algorithms lesson “Recursion and backtracking”".
3. If a question names a course ("What is machine learning?"), MT lists that course's real
   lesson titles.
4. If nothing matches, MT says it could not find the topic. It does not guess.

## Limits

- Retrieval compares words and word pieces (stems and trigrams), not deep meaning. Content
  without shared words may not be found. In that case MT says it could not find the topic
  instead of guessing. For example, "How does a computer learn using examples?" does not
  match the Machine Learning lessons because they share no content words.
- The check-answer reply counts shared words. It does not detect meaning, negation or a
  swapped order. A wrong answer that reuses the same words can score high, so the reply
  always shows the lesson sentence and calls itself a word check.
- Generated questions and a hosted language model are not part of this step.
- If an AI provider is added later, replace `embed()` in `embeddings.js` and the reply
  builder in `tutor.js`. Keep `sources` and the `grounded` flag.

## Check

`node scripts/test-nlp.mjs`
