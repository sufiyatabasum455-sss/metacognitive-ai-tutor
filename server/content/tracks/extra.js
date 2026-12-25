/* Extra advanced lessons that bring dsa, web, genai and linux to 10 lessons and 100 questions each. */
const q = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation })

export const dsa = {
  id: 'dsa-bit',
  title: 'Bit manipulation',
  level: 'Advanced',
  minutes: 14,
  intro:
    'Bit operations work on the binary form of a number. They are fast and use little memory. Common uses are flags, counting bits, and finding the single value that appears once.',
  points: [
    'x & (x - 1) clears the lowest set bit.',
    'x ^ x is 0, so XOR cancels equal pairs.',
    'x & 1 tells you if x is odd.',
  ],
  code: 'def ones(n):\n    count = 0\n    while n:\n        n &= n - 1\n        count += 1\n    return count',
  questions: [
    q('dsa-bit-q1', 'easy', 'What does x & 1 return for an odd number?', ['1', '0', 'x', '-1'], 0, 'The lowest bit is set on odd numbers.'),
    q('dsa-bit-q2', 'easy', 'What does x ^ x give?', ['0', 'x', '1', '-x'], 0, 'Equal bits cancel in XOR.'),
    q('dsa-bit-q3', 'easy', 'What does a left shift by 1 do?', ['Doubles the number', 'Halves the number', 'Adds one', 'Flips the sign'], 0, 'Each shift left multiplies by two.'),
    q('dsa-bit-q4', 'medium', 'What does x & (x - 1) do?', ['Clears the lowest set bit', 'Sets the lowest bit', 'Counts the bits', 'Doubles the number'], 0, 'Subtraction turns the low bit into a borrow.'),
    q('dsa-bit-q5', 'medium', 'How do you find the value that appears once when all others appear twice?', ['XOR all values', 'Sum all values', 'Sort and take the last', 'Use a hash of squares'], 0, 'Pairs cancel and the single value stays.'),
    q('dsa-bit-q6', 'medium', 'What is the time cost of x & (x - 1) in a loop that counts bits?', ['O(number of set bits)', 'O(n²)', 'O(log n) always', 'O(32) for all inputs'], 0, 'Each step removes one set bit.'),
    q('dsa-bit-q7', 'medium', 'What does a right shift by 1 do to a positive integer?', ['Halves it, rounding down', 'Doubles it', 'Reverses its bits', 'Adds one'], 0, 'Bits move one place to the right.'),
    q('dsa-bit-q8', 'hard', 'How do you test if a number is a power of two?', ['n > 0 and n & (n - 1) == 0', 'n % 3 == 0', 'n & 1 == 0', 'n ^ 2 == 0'], 0, 'A power of two has exactly one set bit.'),
    q('dsa-bit-q9', 'hard', 'What does the XOR of 5 (101) and 3 (011) give?', ['6 (110)', '8 (1000)', '2 (010)', '1 (001)'], 0, 'Bits that differ become 1.'),
    q('dsa-bit-q10', 'hard', 'Why do flags use bits instead of booleans in tight storage?', ['Many flags share one integer', 'Bits are easier to read', 'Booleans cannot be false', 'Integers are always smaller'], 0, 'One integer holds up to 32 or 64 flags.'),
  ],
}

export const web = {
  id: 'web-deploy',
  title: 'Build, deploy and environments',
  level: 'Advanced',
  minutes: 15,
  intro:
    'A build turns source files into files a browser can serve. Deploy puts those files on a host. Environments keep development, staging and production apart so a test change never reaches real users.',
  points: [
    'Build output is static and can be cached for a long time.',
    'Environment variables hold secrets and per-environment settings.',
    'A health check tells the host when the app is ready.',
  ],
  code: 'npm run build\n# upload dist/ to the host\n# set API_URL in the host environment',
  questions: [
    q('web-d-q1', 'easy', 'What does a build step do?', ['Turns source files into files the browser can run', 'Starts a database', 'Writes tests', 'Deploys to production'], 0, 'Bundling and minifying happen here.'),
    q('web-d-q2', 'easy', 'What is an environment?', ['A separate setup such as development or production', 'A CSS file', 'A browser tab', 'A package manager'], 0, 'Each environment has its own config and data.'),
    q('web-d-q3', 'easy', 'Where should an API key for a backend live?', ['In a server environment variable', 'In the HTML', 'In a public JS file', 'In the URL'], 0, 'The server keeps secrets out of the browser.'),
    q('web-d-q4', 'medium', 'Why put a hash in built file names?', ['So caches update when the file changes', 'To hide the file', 'To make files smaller', 'To avoid HTTPS'], 0, 'A new name forces a fresh download.'),
    q('web-d-q5', 'medium', 'What does a health check endpoint return?', ['A small status that says the app is up', 'The full database', 'The source code', 'A user token'], 0, 'Hosts poll it to route traffic.'),
    q('web-d-q6', 'medium', 'What is the purpose of a staging environment?', ['To test a release before production', 'To store backups', 'To serve static images', 'To replace development'], 0, 'It mirrors production with test data.'),
    q('web-d-q7', 'medium', 'Why must the API URL come from config, not code?', ['The same build runs in more than one environment', 'Config is faster', 'Code cannot hold strings', 'URLs change every hour'], 0, 'One build serves dev, staging and production.'),
    q('web-d-q8', 'hard', 'What does a rollback do?', ['Returns the app to the last good release', 'Deletes the database', 'Rebuilds from scratch', 'Runs the tests again'], 0, 'The previous version is served again.'),
    q('web-d-q9', 'hard', 'Why serve static assets from a CDN?', ['Users get files from a nearby server', 'It changes the file content', 'It removes the build step', 'It writes the API'], 0, 'Distance and cache hits both drop load time.'),
    q('web-d-q10', 'hard', 'What does a smoke test after deploy check?', ['That the main paths still work', 'That every unit test passes', 'That the code is pretty', 'That git is clean'], 0, 'It catches a broken release fast.'),
  ],
}

export const genai = {
  id: 'genai-tuning',
  title: 'Prompting, RAG or fine-tuning',
  level: 'Advanced',
  minutes: 15,
  intro:
    'A prompt is the cheapest fix. Retrieval adds your own documents to the prompt at request time. Fine-tuning changes the model weights with your examples. Pick the smallest tool that solves the problem.',
  points: [
    'Use a prompt first for tone and format.',
    'Use RAG when the answer lives in your documents and changes.',
    'Use fine-tuning for a fixed style or a narrow task with many examples.',
  ],
  code: 'chunks = search(question, top_k=4)\nprompt = build_prompt(question, chunks)\nanswer = model(prompt)',
  questions: [
    q('gen-t-q1', 'easy', 'What is the cheapest way to change model output?', ['A clear prompt', 'Fine-tuning', 'A new model', 'More GPUs'], 0, 'Prompt changes need no training.'),
    q('gen-t-q2', 'easy', 'What does RAG add to a prompt?', ['Text from your own documents', 'New model weights', 'A database schema', 'A user token'], 0, 'Retrieved chunks give the model facts.'),
    q('gen-t-q3', 'easy', 'What does fine-tuning change?', ['The model weights', 'The prompt only', 'The database', 'The UI'], 0, 'Training updates the parameters.'),
    q('gen-t-q4', 'medium', 'When is RAG the best choice?', ['The facts are in your documents and change often', 'You want a new writing style', 'The model is too small', 'You have no documents'], 0, 'Fresh facts come from retrieval, not weights.'),
    q('gen-t-q5', 'medium', 'When is fine-tuning the best choice?', ['A fixed style or narrow task with many examples', 'Fast-changing facts', 'A one-off question', 'You need a cheaper GPU'], 0, 'Repeated patterns are learned from examples.'),
    q('gen-t-q6', 'medium', 'What is a chunk in RAG?', ['A small passage kept in the index', 'A model layer', 'A user message', 'A token limit'], 0, 'Small passages match questions better.'),
    q('gen-t-q7', 'medium', 'Why show sources in a RAG answer?', ['Users can check the claim', 'It makes the answer longer', 'It hides errors', 'It trains the model'], 0, 'A citation lets the reader verify the fact.'),
    q('gen-t-q8', 'hard', 'What is a common failure of RAG?', ['Retrieval returns passages that do not answer the question', 'The model cannot read English', 'The prompt is too short', 'The index is too small'], 0, 'Bad retrieval gives bad context.'),
    q('gen-t-q9', 'hard', 'What does a hallucination look like in a RAG system?', ['A confident answer that the sources do not support', 'A slow response', 'A missing source link', 'A short answer'], 0, 'The model fills gaps instead of saying it does not know.'),
    q('gen-t-q10', 'hard', 'Why measure before you fine-tune?', ['To prove the prompt and RAG options are not enough', 'To save disk space', 'To pick a colour', 'To avoid tests'], 0, 'Each step costs more than the one before.'),
  ],
}

export const linux = {
  id: 'linux-containers',
  title: 'Containers and deployment',
  level: 'Advanced',
  minutes: 15,
  intro:
    'A container packs an app and its dependencies into one image. The image runs the same on a laptop and a server. Use one process per container and keep secrets out of the image.',
  points: [
    'A Dockerfile defines the image in layers.',
    'Volumes keep data after the container stops.',
    'Never copy a .env file with secrets into an image.',
  ],
  code: 'FROM node:20-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nCMD ["node", "server.js"]',
  questions: [
    q('lin-c-q1', 'easy', 'What is a container image?', ['A packaged app and its dependencies', 'A running process', 'A text editor', 'A network card'], 0, 'The image is the template for containers.'),
    q('lin-c-q2', 'easy', 'What does a Dockerfile do?', ['Describes how to build an image', 'Starts a browser', 'Edits the kernel', 'Runs tests only'], 0, 'Each line adds a layer.'),
    q('lin-c-q3', 'easy', 'What keeps container data after it stops?', ['A volume', 'A layer', 'A port', 'A shell'], 0, 'Volumes live outside the container.'),
    q('lin-c-q4', 'medium', 'Why copy package files before the source code?', ['So the dependency layer is cached', 'To make the image larger', 'To hide the source', 'To avoid a build'], 0, 'A cached layer skips a slow install.'),
    q('lin-c-q5', 'medium', 'Why use a small base image such as alpine?', ['Smaller image and fewer packages to attack', 'It runs faster code', 'It has no shell', 'It skips the network'], 0, 'Fewer files mean less size and risk.'),
    q('lin-c-q6', 'medium', 'What does a port mapping do?', ['Sends host traffic to a container port', 'Opens a firewall only', 'Copies files', 'Creates a user'], 0, 'The host port forwards to the container.'),
    q('lin-c-q7', 'medium', 'Why should secrets not be in the image?', ['Anyone with the image can read them', 'They slow the build', 'They break the shell', 'They are too long'], 0, 'Image layers are easy to inspect.'),
    q('lin-c-q8', 'hard', 'What is the risk of running as root in a container?', ['A breakout gets more power on the host', 'The app runs slower', 'The image cannot start', 'Ports stop working'], 0, 'A non-root user limits the damage.'),
    q('lin-c-q9', 'hard', 'What does a multi-stage build do?', ['Builds in one stage and copies only the output', 'Runs two containers', 'Uses two hosts', 'Skips the tests'], 0, 'The final image stays small.'),
    q('lin-c-q10', 'hard', 'Why should a container handle SIGTERM?', ['To stop cleanly before the host kills it', 'To restart itself', 'To ignore logs', 'To open a port'], 0, 'A clean stop closes connections and files.'),
  ],
}

export default { dsa, web, genai, linux }
