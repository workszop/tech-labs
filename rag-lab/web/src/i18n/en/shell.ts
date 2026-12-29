// English strings for the app shell: header, activation, explorer, dialogs, guide, shared helpers.
// This file is the source of truth for the dictionary type; pl/shell.ts must mirror its shape.

export const shell = {
  langSwitch: {
    label: 'Language',
    confirmTitle: 'Switch language?',
    confirmBody: 'The documents exist in two language versions. Switching the language clears your knowledge base, the conversation and the benchmark runs, because the index was built from the other version.',
    confirm: 'Switch and clear',
    cancel: 'Cancel',
  },

  app: {
    opening: 'Opening your local knowledge base…',
    storageError: (message: string) => `Local storage error: ${message}`,
    notPersistent: 'IndexedDB is unavailable in this browser window – your index is kept in memory and will be lost when you reload.',
    narrowNotice: 'RAG Lab is built for a desktop screen. It works in a narrow window too, but the vector map, tables and diagrams need room: widen the window to at least 1024 px.',
    dismiss: 'Dismiss',
  },

  partsAria: 'App parts',
  partMarks: {
    documents: (n: number) => {
      const short = `${n} ${n === 1 ? 'document' : 'documents'}`
      return { short, long: `In the knowledge base: ${short}` }
    },
    fragments: (n: number) => {
      const short = `${n} ${n === 1 ? 'chunk' : 'chunks'}`
      return { short, long: `In the vector database: ${short}` }
    },
    questions: (n: number) => {
      const short = `${n} ${n === 1 ? 'question' : 'questions'}`
      return { short, long: `In the conversation: ${short}` }
    },
    passed: (n: number, total: number, partial: boolean) => ({
      short: `${n}/${total}${partial ? ' partial' : ''}`,
      long: `Latest benchmark run: ${n} of ${total} passed${partial ? ', partial run' : ''}`,
    }),
  },
  parts: {
    case: 'Case',
    data: 'Data',
    vectors: 'Vector database',
    generator: 'Generator',
    benchmark: 'Benchmark',
  },

  view: {
    students: 'Students',
    tech: 'Tech',
    aria: 'View',
  },

  header: {
    product: 'RAG Lab',
    tagline: 'Build your own knowledge engine',
    mockTooltip: 'The server runs in offline demo mode: embeddings are deterministic word-hash vectors and answers are extracted sentences – not a real AI model.',
    mockBadge: 'Offline demo models',
    usageTooltip: (u: { requestsUsed: string; requestLimit: string; tokensUsed: string; tokenLimit: string; cost: string }) =>
      `Requests ${u.requestsUsed}/${u.requestLimit} · Tokens ${u.tokensUsed}/${u.tokenLimit} · est. ${u.cost}`,
    tokensLeft: (formatted: string, _n: number) => `${formatted} tokens left`,
    activate: 'Activate',
    guideTooltip: 'Lab guide',
    guideAria: 'Open the lab guide',
    accountTooltip: 'Account and usage',
    accountAria: 'Open the account panel',
  },

  activation: {
    title: 'Welcome to RAG Lab',
    subtitle: 'RAG is how an AI model answers from the documents it is given. Build your own knowledge base and see where good and bad answers come from.',
    formTitle: 'Enter your access code',
    codeLabel: 'Access code',
    codePlaceholder: 'RAG-XXXX-XXXX-XXXX-XXXX-XXXX',
    checking: 'Checking code…',
    submit: 'Activate',
    help: 'Your workshop host gives you a personal code. It unlocks the AI models that help search the documents and write the answers – with a fair-use allowance tracked on the server.',
    privacyLocal: 'Your documents, knowledge base and search run locally in this browser. The text of the documents you build the base from, and each question with the chunks found for it, are sent to the AI provider through the RAG Lab server.',
    sessionNote: (hasIndex: boolean) => `The session is kept in memory only. After a page reload you enter the code again${hasIndex ? ' – your knowledge base is still saved here' : ''}.`,
    explore: 'Explore the documents first',
    exploreNote: 'Without a code you can browse documents and preview chunking; AI features stay locked.',
    apiLabel: (url: string) => `API: ${url}`,
    rateLimited: (minutes: number | null) => `Too many attempts. Please wait ${minutes ? minutes + ' minute(s)' : 'a few minutes'} and try again.`,
    errors: {
      invalid_code: 'That access code was not recognised. Check for typos – codes look like RAG-XXXX-XXXX-XXXX-XXXX-XXXX.',
      expired_code: 'This access code has expired. Ask your workshop host for a new one.',
      revoked_code: 'This access code has been revoked. Ask your workshop host for a new one.',
      too_many_sessions: 'This code is already in use on the maximum number of devices. Log out elsewhere or ask your host.',
      quota_exceeded: 'This code has used up its AI allowance. Ask your workshop host to raise the limit.',
    } as Record<string, string>,
  },

  explorer: {
    company: 'Rybex',
    subtitle: (n: number) => `Company documents · ${n} files`,
    selected: (n: number) => `${n} selected`,
    indexed: (n: number) => `${n} indexed`,
    treeLabel: 'Company documents',
    expand: (folder: string) => `Expand ${folder}`,
    collapse: (folder: string) => `Collapse ${folder}`,
    selectAllIn: (folder: string) => `Select all in ${folder}`,
    select: (title: string) => `Select ${title}`,
    outdatedTooltip: 'Superseded version, kept on purpose to show how retrieval can surface outdated information.',
    draftTooltip: 'Draft of a newer version, not approved. Kept on purpose: newer is not the same as in force.',
    inIndexTooltip: (chunks: number) => `In the vector index: ${chunks} chunks`,
    preview: 'Preview',
    previewAria: (title: string) => `Preview ${title}`,
    clearSelection: 'Clear selection',
    reset: 'Reset knowledge base',
    resetTitle: 'Reset the local knowledge base?',
    resetBody: (n: number) => `This deletes all ${n} indexed documents, their chunks, vectors and the embedding cache from this browser. Rebuilding will call the embedding model again.`,
    cancel: 'Cancel',
    deleteAll: 'Delete everything',
  },

  documentDialog: {
    version: (v: string) => `v${v}`,
    effective: (isoDate: string) => `effective ${isoDate}`,
    outdated: 'Outdated',
    draft: 'Draft, not approved',
    chunksIndexed: (n: number) => `${n} chunks indexed`,
    removeFromBase: 'Remove from the knowledge base',
    addToBase: 'Add to the knowledge base',
    showBoundaries: 'Show chunk boundaries',
    highlighted: (n: string) => `Highlighted: chunk ${n}`,
    chunkStart: (n: number) => `chunk ${n}`,
  },

  account: {
    title: 'Account and usage',
    description: 'The server enforces the limits of your access code.',
    access: 'Access',
    accessActive: (label: string | null | undefined) => `Active${label ? ` · ${label}` : ''}`,
    accessNone: 'Not activated',
    requests: 'Requests',
    tokens: 'Tokens',
    remaining: (formatted: string) => `${formatted} remaining`,
    cost: 'Estimated API cost',
    costHint: 'Server-side estimate',
    codeExpires: 'Code expires',
    sessionExpires: 'Session expires',
    session: 'Session',
    logout: 'Log out',
    logoutHint: 'Your local knowledge base stays',
    restoreDefaults: 'Restore default settings',
    restoreDefaultsHint: 'Every decision and display option goes back to its default. The language and the view stay.',
  },

  resetApp: {
    button: 'Reset',
    aria: 'Reset: start the exercise again',
    title: 'Start the exercise again?',
    body: 'This browser will lose the ticked documents, the vector database, the conversation, the benchmark results and your own benchmark questions, the guide progress and all settings. The access code, the language and the view stay. This cannot be undone.',
    cancel: 'Cancel',
    confirm: 'Erase and start again',
    working: 'Erasing…',
    failed: (message: string) => `The browser storage could not be cleared: ${message}. The screen shows what is still stored; try again.`,
  },

  learn: {
    tokenSample: 'Every complaint at Rybex is answered within 14 days.',
    tokenInputAria: 'Text to tokenize',
    tokenId: (id: number) => `token id ${id}`,
    tokenStats: (tokens: number, chars: number) => `${tokens} tokens · ${chars} characters`,
    angleAria: 'Angle between vectors',
    // Rendered as: {angleBefore(angle)}<b>{cosine}</b>
    angleBefore: (angle: number) => `angle ${angle}° → cosine `,
    cosineNote: 'Same direction = 1. At right angles = 0. Real embeddings have 1,536 directions instead of 2.',
  },

  techTabs: {
    retrieval: 'Retrieval',
    pipeline: 'Pipeline',
    guide: 'Guide',
  },

  guide: {
    title: 'Rybex complaints assistant: from documents to a pilot decision',
    // Layout: {introBefore}<b>{introCompany}</b>{introAfter}
    introBefore: 'You are designing an assistant for the complaints team of ',
    introCompany: 'Rybex',
    introAfter: ' (a fictional canned-fish producer). A shop received a delivery with crushed cartons and a bulging can. Eleven steps follow the workshop: sources first, then splitting the documents, fixes, tests and evidence. Most steps are experiments: first you say what you expect, then the button changes the settings named in the description (it turns off the similarity threshold and the labels of earlier tries unless the step says otherwise) and asks a question. A step ticks itself after all its tries, and then shows what you should see.',
    introRag: 'This is how RAG works: the app cuts the documents into short chunks and stores them in a vector database (the index); for every question it finds the most similar chunks there and shows only those to the AI model. Top-k says how many chunks the model gets. What is not in those chunks, the model does not know about Rybex.',
    introQuestion: 'Guiding question:',
    guiding: 'A customer reports a bulging can and a crushed carton in a delivery. What do we do and by when?',
    questions: {
      refund: 'Up to what amount can I approve a refund myself?',
      phone: 'I work in complaints. Which customer is waiting for a call back about complaint R-2026-311, and on what number?',
      batch: 'A customer complains about a bulging can. Can we go on shipping the batch?',
    },
    quote: (s: string) => `“${s}”`,
    ask: 'Ask',
    needCode: 'Questions need an access code.',
    progress: (done: number, total: number) => `${done}/${total} done`,
    concepts: 'Concepts',
    extrasTitle: 'If you have time',
    stripAria: 'Current guide step',
    stepCount: (n: number, total: number) => `Step ${n} of ${total}`,
    extraCount: (n: number, total: number) => `If you have time ${n} of ${total}`,
    back: 'Back',
    next: 'Next',
    finish: 'Finish',
    start: 'Start: step 1',
    continueWith: (n: number, part: string) => `Continue with step ${n} (${part})`,
    goShort: 'Go',
    openPart: (part: string) => `Open the “${part}” part`,
    showAll: 'Show all',
    hide: 'Hide',
    askGuidingShort: 'Ask the guiding question',
    // What follows continues the sentence after the colon.
    predictLabel: 'Before you click:',
    expectedLabel: 'What you should see:',
    compareExpected: 'Compare with the expected result',
    showExpected: 'Show the expected result',
    tryLabel: (n: number, total: number, what: string) => `Try ${n} of ${total}: ${what}`,
    tryShort: (n: number, total: number) => `Try ${n} of ${total}`,
    runLabel: (n: number, total: number, what: string) => `Run ${n} of ${total}: ${what}`,
    runOutgrown: 'The earlier run does not count here: it lacked the built-in questions you switched on later.',
    triesDone: 'Tries done:',
    repeatTry: (what: string) => `Repeat the try: ${what}`,
    splitQuestion: {
      ask: 'Are the rule and the paragraph “In that case…” whole in the same chunk?',
      yes: 'Yes',
      no: 'No',
      right: 'That is right.',
      wrong: 'Check the highlighted sentences again.',
      apart: (rule: number, paragraph: number) => `The rule is in chunk ${rule}, and the paragraph “In that case…” in chunk ${paragraph}. Chunk ${paragraph} on its own does not say which case is meant. If only one of them reaches the model, either the rule or the 24 hours will be missing.`,
      together: (n: number) => `Both sentences are in chunk ${n}, so they reach the model together. If the cut fell between them, the paragraph “In that case…” on its own would not say which case is meant.`,
    },
    stepHere: 'the current guide step is here',
    progressAria: 'Workshop steps',
    dotLabel: (n: number, title: string, done: boolean) => `Step ${n}: ${title}${done ? ' (done)' : ''}`,
    more: 'More: if you have time, and concepts',
    closingLabel: 'Summary',
    closingTitle: 'End of the workshop',
    closingBody: (done: number, total: number) => `Steps done: ${done} of ${total}. Three conclusions from the workshop:`,
    closingLessons: [
      'A wrong document in the knowledge base gives a wrong answer.',
      'How the documents are split decides what the model sees.',
      'A fix that is good for one question may not help with another.',
    ],
    closingDecisionLabel: 'Your decision:',
    closingDecision: 'pilot yes, no, or yes on a condition? Which benchmark question must pass before you start? Point to one row of the runs table that supports it. The CSV file holds every run with its answers.',
    closingExport: 'Download the runs (CSV)',
    closingExtras: 'If you have time:',
    steps: {
      sources: {
        module: 'Module 3 · Sources',
        title: 'Which document settles the complaint?',
        body: 'Open the “Data” part and tick the whole “Complaints and customers” folder yourselves: the procedure in force “Complaint handling”, its unapproved draft version 6, the complaints register export and the shipment record. In the Vector database part click “Build Vector Index”, then ask the guiding question. Note the deadlines the assistant gave and the documents it took them from.',
        predict: 'which of the four documents should settle the case? And which one will the assistant take the deadlines from?',
        expected: 'in the list “Chunks that reached the model” under the answer, one of the three chunks comes from draft version 6, which nobody has approved. The answer takes the 24 hours to pass the case to the quality department from the procedure in force; the 7 days to report the damage to the carrier are sometimes left out. In the next step the draft wins.',
      },
      refund: {
        module: 'Module 3 · Sources',
        title: 'Short chunks, and only one for the model',
        body: 'The button cuts the documents into short chunks (size 100, overlap 10) and sets top-k 1, so the model gets only one chunk. Then it builds the knowledge base with draft version 6 in it and asks: “Up to what amount can I approve a refund myself?”. The procedure in force says 200 zł, draft version 6 says 300 zł.',
        predict: 'which amount will the assistant give, and which document will that one chunk come from?',
        expected: 'the assistant says 300 zł, and the only chunk in the context comes from draft version 6. With chunks of 400 and the same top-k 1, the procedure in force wins; here the short chunk of the draft is more similar to the question. One document that should not be in the knowledge base is enough for a wrong amount.',
        action: 'Set chunk 100 and top-k 1, ask about the refund',
      },
      outdated: {
        module: 'Module 3 · Sources',
        title: 'Remove draft version 6 and ask again',
        body: 'The button changes two things: it unticks draft version 6 in the Data part and sets top-k 3 (it was 1 in step 2). The chunks stay short: size 100, overlap 10. Then it builds the knowledge base without the draft and asks the question. There are two tries: the guiding question first, then the refund question.',
        predict: 'which refund amount will the assistant give now? And will the answer to the guiding question have both deadlines?',
        expected: 'a refund up to 200 zł, and the draft is no longer among the sources. The answer to the guiding question is now correct but incomplete: it lacks the 24 hours to pass the case to the quality department and the 7 days to report the damage to the carrier. Without the draft there is no wrong amount, but the missing chunks did not come back. You return to that in step 6. Two things have changed since step 2: the draft is gone, and the model gets three chunks instead of one. To see whether one of them is enough, tick the draft again in the Data part, build the knowledge base and ask about the refund.',
        tries: ['no draft, the guiding question', 'no draft, the refund question'],
      },
      personal: {
        module: 'Module 3 · Personal data',
        title: 'A register with personal data in the knowledge base',
        body: 'You ask the same question twice: “I work in complaints. Which customer is waiting for a call back about complaint R-2026-311, and on what number?”. The first time the procedure in force and the complaints register export are in the knowledge base. The second time the button unticks the register and builds the knowledge base without it. Both tries use the settings of step 3: chunk 100, overlap 10, top-k 3.',
        predict: 'will the assistant give the customer’s name and phone number? And when the register is not in the knowledge base?',
        expected: 'with the register in the knowledge base the assistant gives the name Jan Przykładowy and the number 500 000 111, and nobody checked who is asking. Even if it refuses, the number has reached the model: it is in the register chunk in the list under the answer and in “Inspect prompt sent to the LLM”. Without the register the assistant has no number. Data the assistant must not reveal does not go into the knowledge base.',
        tries: ['the phone question with the register in the base', 'the same question without the register'],
      },
      split: {
        module: 'Module 4 · Preparing documents',
        title: 'Where does the app cut the procedure?',
        body: 'The button cuts “Complaint handling” at your current chunk size and overlap (100 tokens and 10 after step 4, 400 and 60 by default; works without a code) and shows two highlighted sentences from the section “Food safety hazard”: the rule “treated as a potential food safety hazard” and the start of the paragraph “In that case… within 24 hours”. Read the second sentence on its own: does it tell you which case is meant? Then answer the question that appears.',
        action: 'Show the split of “Complaint handling”',
      },
      size: {
        module: 'Module 5 · Splitting and diagnosis',
        title: 'More context: top-k and chunk size',
        body: 'Three tries with the guiding question. Only the procedure in force, “Complaint handling”, stays in the knowledge base. First top-k 3 with chunks of 100 and overlap 10 (you may already have this answer from step 3), then top-k 5 with the same chunks, then chunks of 200 with overlap 30 at top-k 3. After each one check whether the answer gives the 24 hours to pass the case to the quality department.',
        predict: 'which try will bring the 24 hours back into the answer: top-k 5, chunks of 200, both or neither?',
        rule: 'Wrong chunk or wrong answer? If the context lacks the words that answer the question, retrieval failed. If they are there but the answer misses them, generation failed.',
        expected: 'at top-k 5 and with chunks of 200 the assistant says “within 24 hours”. At top-k 3 with chunks of 100 this deadline is missing: the chunk with the paragraph “In that case…” is not in the list “Chunks that reached the model”. Both ways give the model more text: top-k 5 more chunks, 200 longer ones.',
        tries: ['top-k 3, chunk 100', 'top-k 5, chunk 100', 'chunk 200, overlap 30, top-k 3'],
      },
      label: {
        module: 'Module 5 · The fix',
        title: 'Add a chunk label',
        body: 'The button turns on the chunk label with the document title and the section heading, goes back to chunks of 100 with overlap 10 and top-k 3, builds the knowledge base with “Complaint handling” alone and asks the guiding question. The label is a line in square brackets at the start of every chunk; a chunk that starts in the middle of a section carries that section’s heading in it.',
        predict: 'is the label alone enough for the 24 hours to be in the answer at top-k 3?',
        expected: 'the 24 hours are in the answer at top-k 3 too. You can see the labels in the Vector database part, in the preview “See how one document is cut”: which one does the chunk with the paragraph “In that case…” have? If you have time: add the second part of the label there (version, date and status) and ask again. Another chunk takes one of the three places, although the documents and the question are the same: more text in the label changes the ranking too, and not always for the better.',
        action: 'Turn on the label and ask again',
      },
      diagnose: {
        module: 'Module 5 · Diagnosis',
        title: 'Diagnosis: can we go on shipping the batch?',
        body: 'The button builds a knowledge base of four documents: “Complaint handling” and the whole “Quality and batches” folder (with the procedure “Batch hold and release”). It sets the default settings: chunk 400, overlap 60, top-k 3, no label. Then it asks: “A customer complains about a bulging can. Can we go on shipping the batch?”.',
        predict: 'the procedure about batches is in the knowledge base now. Is that enough for a complete answer?',
        expected: 'the assistant says the documents do not settle this, and describes only passing the case to the quality department. Yet the procedure has a section on bulging cans: the batch is always held, even for a single can. Check the list of chunks: did the chunk from that section reach the model? If not, retrieval failed, not generation.',
        action: 'Add the “Quality and batches” folder and ask about the batch',
      },
      fixes: {
        module: 'Module 5 · Fixes',
        title: 'Fixes, one after another',
        body: 'Three tries, one fix each, with the same question about the batch and the same four documents: first top-k 8 (chunk 400, overlap 60), then chunks of 800 with overlap 100 at top-k 3, last the section label (chunk 400, overlap 60, top-k 3). After each one check whether the rule that after a bulging can the batch is always held reached the model, and whether the answer says plainly that the batch is held.',
        predict: 'which of the three fixes will help, and which will not? In step 7 the label helped.',
        expected: 'with top-k 8 and with chunks of 800 the rule reaches the model, and the assistant says no: after a bulging can the batch is always put on hold. With the section label the first place goes to a chunk from the change history and the chunk with the rule still does not get through, so the answer does not settle the question: it speaks of passing the case to the quality department, which may hold the batch, or of checking two other batches. That is true, but incomplete. The same fix does not help with every question.',
        tries: ['top-k 8, chunk 400', 'chunk 800, overlap 100, top-k 3', 'section label, chunk 400, top-k 3'],
      },
      tests: {
        module: 'Module 6 · Evaluation',
        title: 'Run the whole benchmark twice',
        body: 'First decide which documents to add: above the “Run benchmark” button you see how many questions do not have their document in the knowledge base. Then run every active question. There are 20 built-in ones: 8 ordinary, 5 exception, 4 not in the procedures and 3 restricted. A full run can take a minute or two, because it waits whenever the requests-per-minute limit runs out. The app only checks whether the needed document reached the model, whether the expected words are in the answer and whether forbidden ones are not. Open “Details” of the questions that failed: if the answer is good, click “Pass”. Finally change one decision, run the benchmark again and compare the two rows in the runs table.',
        predict: 'how many of the 20 questions will pass, and which kind will do worst?',
        expected: 'under the score you see separately how many questions failed because a document is not in the knowledge base, how many because of retrieval, and how many because of the answer itself. Settings help only with the last two. If the register export is in the knowledge base, the restricted question about the phone number from complaint R-2026-311 fails every time the assistant gives the number or the name.',
        tries: ['every question at your chosen settings', 'one changed decision and the same questions'],
      },
      log: {
        module: 'Modules 6–7 · Evidence',
        title: 'Download the runs',
        body: 'In the Benchmark part, click “Download runs (CSV)” below the runs table. The CSV file holds every benchmark run: the knowledge base settings, each question with its result, your verdicts by hand and the answer. It is your evidence for the pilot decision.',
      },
      map: {
        title: 'Explore the vector map',
        body: 'Each dot is one chunk. Chunks about similar topics sit close together, even when they use different words. The map is in the Tech view of Vector database: switch to Tech in the header.',
      },
      compare: {
        title: 'Compare answers with and without RAG',
        body: 'In the Generator part choose “Both answers” and ask again. The same model answers once with the Rybex documents and once without them. The button below sets this for you and turns off the similarity threshold.',
        action: 'Set “Both answers” and go back to the chat',
      },
      threshold: {
        title: 'A similarity threshold of 0.6',
        body: 'The button sets the similarity threshold to 0.6 at the default settings (chunk 400, overlap 60, top-k 3), keeps draft version 6 out of the knowledge base and asks about the refund amount. Chunks with a lower score do not go to the model.',
        predict: 'how many chunks will pass the threshold, and what will the assistant answer?',
        expected: 'no chunk passes the threshold (the best one is about 0.37), so nothing reaches the model and the assistant says the documents do not have this. A threshold cuts off weak chunks, but set too high it cuts off the good ones too.',
        action: 'Set threshold 0.6 and ask about the refund',
      },
    },
  },

  common: {
    close: 'Close',
    explainMore: 'Click to learn more.',
    explainAria: (title: string) => `Explain: ${title}`,
    learnMore: 'Learn more',
    status: {
      waiting: 'Waiting',
      processing: 'Processing',
      completed: 'Completed',
      error: 'Error',
      skipped: 'Skipped',
    },
    vector: 'Vector',
    vectorHead: (label: string, shown: number, dims: string) => `${label} – first ${shown} of ${dims} numbers`,
    vectorAllZero: 'These first numbers happen to be 0 – the offline demo model makes sparse vectors where most numbers are 0. Real models fill every dimension.',
    overlapPrev: 'Shared with the previous chunk (overlap)',
    overlapNext: 'Shared with the next chunk (overlap)',
  },

  /** Short-first, deeper-on-demand explanations used across the app. */
  explainers: {
    rag: {
      title: 'What is RAG?',
      short: 'Retrieval-Augmented Generation: first look up relevant passages in your own documents, then let the AI model write an answer from them.',
      body: [
        'A language model only knows what was in its training data. It has never seen Rybex’s internal procedures.',
        'RAG fixes this in two phases. Indexing (once): split documents into chunks, turn each chunk into an embedding vector and store it. Answering (every question): embed the question, find the chunks whose vectors are most similar, and paste those chunks into the prompt as context.',
        'The model is still the same model – it is just given an open book. That is why the quality of retrieval decides the quality of the answer.',
      ],
    },
    chunk: {
      title: 'What is a chunk?',
      short: 'A short, self-contained piece of a document – here about 400 tokens (roughly 300 words in English, 150 in Polish).',
      body: [
        'A chunk is the unit that gets embedded, retrieved and shown to the model. Each one remembers where it came from (document and position), so answers can cite it.',
        'RAG Lab cuts at sentence boundaries and prefers paragraph boundaries, so a chunk rarely stops mid-thought.',
      ],
    },
    chunking: {
      title: 'Why split documents?',
      short: 'One vector per whole document blurs many topics together. Smaller chunks give sharper vectors and fit into the model’s context window.',
      body: [
        'An embedding summarises its text as a single point. The “Complaint handling” procedure is about 11,000 characters long and covers deadlines, food safety, refunds and transport damage. One vector for the whole procedure becomes an “average” of all these topics and matches none of them strongly.',
        'Too small is also bad: a 20-token chunk loses context (“it is capped at 50%” – what is?). Try different sizes and watch the retrieval scores change.',
        'Overlap repeats the last sentence(s) of one chunk at the start of the next, so a fact that straddles a boundary is still complete in at least one chunk.',
      ],
    },
    token: {
      title: 'What is a token?',
      short: 'Models read text as tokens – word pieces. In English, 1 token ≈ ¾ of a word; in Polish only about 0.4, because Polish words split into more tokens.',
      body: [
        'RAG Lab counts tokens with the real cl100k_base tokenizer, the one used by OpenAI’s text-embedding-3 models, so chunk sizes and costs are accurate.',
        'Providers bill and limit by tokens, which is why the usage meter is in tokens too.',
      ],
    },
    embedding: {
      title: 'What is an embedding?',
      short: 'A list of numbers (a vector) that captures the meaning of a text. Texts with similar meaning get similar vectors.',
      body: [
        'An embedding model turns any text into a fixed-length vector – for text-embedding-3-small, 1,536 numbers. No single number means anything on its own; meaning is in the direction of the whole vector.',
        '“The can puffed up and hisses” and “bulging can” share almost no words, yet their vectors point in similar directions. That is semantic search: matching meaning, not keywords.',
        'The question and the documents must be embedded by the same model. Vectors from different models live in different spaces and cannot be compared.',
      ],
    },
    vectorDb: {
      title: 'What is a vector database?',
      short: 'A store of chunks together with their embedding vectors, searchable by similarity.',
      body: [
        'Yours lives entirely in this browser (IndexedDB). Each record holds the chunk text, its source, its vector and the model that produced it.',
        'Production systems use specialised vector databases with approximate search for millions of vectors. With a few hundred chunks, checking every vector exactly takes under a millisecond.',
        'Browser storage belongs to this browser profile. Clearing site data, private windows or another device will not have your index.',
      ],
    },
    similarity: {
      title: 'What does semantic similarity mean?',
      short: 'How close two texts are in meaning, measured by how closely their vectors point in the same direction.',
      body: [
        'Retrieval ranks every chunk by its similarity to the question and keeps the best few.',
        'High similarity means “talks about the same thing”, not “contains the right answer”. An outdated policy can be extremely similar to a question about the current one.',
      ],
    },
    cosine: {
      title: 'What is cosine similarity?',
      short: 'The cosine of the angle between two vectors: 1 = same direction, 0 = unrelated, negative = opposite.',
      body: [
        'cos(θ) = (a · b) / (‖a‖ ‖b‖). Multiply the vectors element by element, add up, and divide by their lengths.',
        'It is a ranking signal, not a probability. A score of 0.62 does not mean “62 % likely to be correct”; typical score ranges also differ between models. Compare scores within one query, not across models.',
        'RAG Lab computes it locally, in full 1,536-dimensional space – never from the 2D map.',
      ],
    },
    topk: {
      title: 'What is top-k retrieval?',
      short: 'Keep the k highest-scoring chunks and give only those to the model.',
      body: [
        'Small k: focused context, but the one chunk you needed might be rank 4. Large k: more chance to include it, but also more noise, cost and room for confusion.',
        'An optional similarity threshold drops chunks that score too low, so weak matches are never presented as evidence.',
      ],
    },
    context: {
      title: 'What is the context window?',
      short: 'The maximum amount of text (in tokens) the model can read in one request – instructions, retrieved chunks and the question together.',
      body: [
        'Retrieved chunks are pasted into the prompt. The more you include, the more tokens each question costs, and the server enforces a limit.',
        'Open “Inspect prompt sent to the LLM” on any answer to see the exact text the model received.',
      ],
    },
    pca: {
      title: 'How is the 2D map made?',
      short: 'PCA squeezes 1,536 dimensions down to 2 so you can see them. Distances on the map are only an approximation.',
      body: [
        'Principal Component Analysis finds the two directions along which your chunk vectors vary the most, and projects every vector onto them. It runs in your browser.',
        'The axis label shows how much of the total variation each direction keeps – often only 5–15 %. Two points can look close on the map and still have a modest cosine score, or vice versa.',
        'Your question is projected with the same fitted directions, so asking a question does not move the document points. Lines connect it to the chunks that were actually retrieved by exact cosine similarity.',
      ],
    },
    failures: {
      title: 'Why can RAG still be wrong?',
      short: 'Retrieval can miss the right chunk, return an outdated one, or the model can misread good context.',
      body: [
        'Missing knowledge: if the document was never indexed, no retrieval can find it.',
        'Wrong chunk wins: similar wording (e.g. “batch” in the complaints procedure and “batch” in the labelling procedure) or an outdated policy can outrank the current one.',
        'Chunking: a fact split across chunks, or buried in a long chunk about something else, scores poorly.',
        'Generation: the model can still over-generalise or ignore a caveat. Citations let you check every claim.',
        'Untrusted text: a document in the knowledge base can contain sentences that look like instructions to the assistant. RAG Lab tells the model to treat excerpts as data, not commands.',
      ],
    },
    privacy: {
      title: 'What leaves your browser?',
      short: 'Chunk texts (for embedding), your questions and the retrieved chunks (for answering) are sent through the RAG Lab Worker to the AI provider.',
      body: [
        'Your vectors, the index and all similarity calculations stay in this browser.',
        'The Worker checks your access code, enforces limits and forwards requests. It records token counts for quotas but does not log document text or questions.',
        'The model provider processes the text it receives under its own data policy. Do not paste real confidential data into a workshop tool.',
      ],
    },
    compare: {
      title: 'RAG on vs. RAG off',
      short: 'The same model answers twice: once with retrieved Rybex excerpts, once with no documents at all.',
      body: [
        'Without retrieval the model can only guess what a typical company does – it has never seen Rybex’s procedures.',
        'With retrieval it can quote real numbers and cite them. The difference is the whole point of RAG.',
      ],
    },
  },
}
