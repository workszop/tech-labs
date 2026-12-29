# Tech Labs

Interactive labs that show how AI systems work, step by step, in the browser.

| Lab | What it is | Live |
|-----|------------|------|
| [RAG Lab](rag-lab/README.md) | Build a small Retrieval-Augmented Generation system from a fictional company's documents and watch every step: chunking, vectors, cosine search, the prompt and the answer. Polish by default, English available. | https://tech-labs.warsztaty-ai.com/rag-lab/ |
| [Service Agent Lab](agent-lab/README.md) | Watch an AI agent handle customer-service requests for a fictional appliance company: which simulated company systems it queries, which tools it calls, what comes back, and when it asks a human for approval. Polish by default, English available. | https://tech-labs.warsztaty-ai.com/agent-lab/ |
| [RYBEX Vision Lab](vision-lab/README.md) | Build a visual quality-control system for a fictional fish cannery: collect and label photos of tins, train a real image classifier in the browser (TensorFlow.js, transfer learning), test it, run it on a 3D production line and estimate the business impact. No server and no API key. Polish by default, English available. | https://tech-labs.warsztaty-ai.com/vision-lab/ |

Each lab lives in its own folder with its own README and is published under the same folder name. Code that RAG Lab and Service Agent Lab share is in [`packages/`](packages): `worker-core` (the Cloudflare Workers), `web-core` (the web apps) and `shared` (both). A change there affects both labs, so run the tests of both. One GitHub Actions workflow, [`.github/workflows/pages.yml`](.github/workflows/pages.yml), checks and builds every lab and publishes the whole site. The site root, https://tech-labs.warsztaty-ai.com/, is the labs index ([index.html](index.html)): add a card there for every new lab, with an illustration in `art/`.

The comic *Jedna zła puszka* / *One Bad Can* (https://tech-labs.warsztaty-ai.com/comic/) introduces the three labs. Its characters also appear on the index and inside the labs: the lamp robot in RAG Lab, the robot with the tool belt in Service Agent Lab, the camera robot in RYBEX Vision Lab. The pages in `comic/` are generated: edit `comic/src/pages.py` (Polish texts and layout) and `comic/src/texts_en.py`, then run `python3 comic/src/build.py`.
