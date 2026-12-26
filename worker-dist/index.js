var __defProp = Object.defineProperty;
var __export = (target, all3) => {
  for (var name in all3)
    __defProp(target, name, { get: all3[name], enumerable: true });
};

// worker/db.js
var DB = null;
function initDb(database) {
  DB = database;
}
var bound = (sql, params) => DB.prepare(sql).bind(...params);
async function one(sql, ...params) {
  return await bound(sql, params).first() || null;
}
async function all(sql, ...params) {
  const out = await bound(sql, params).all();
  return out?.results || [];
}
async function run(sql, ...params) {
  const res = await bound(sql, params).run();
  return {
    lastInsertRowid: Number(res?.meta?.last_row_id ?? 0),
    changes: Number(res?.meta?.changes ?? 0)
  };
}
var now = () => (/* @__PURE__ */ new Date()).toISOString();
async function addEvent(userId, kind, title, meta = "", tone = "#4f46e5") {
  await run(
    "INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)",
    userId,
    kind,
    title,
    meta,
    tone,
    now()
  );
}
function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    classKey: u.class_key,
    xp: u.xp,
    level: u.level,
    streak: u.streak,
    goal: u.goal,
    timezone: u.timezone,
    avatar: u.avatar,
    onboardingDone: !!u.onboarding_done,
    detectionDone: !!u.detection_done,
    joined: u.created_at
  };
}
var SCHEMA = `
CREATE TABLE IF NOT EXISTS users (   id INTEGER PRIMARY KEY AUTOINCREMENT,   name TEXT NOT NULL,   email TEXT NOT NULL UNIQUE,   pass_hash TEXT NOT NULL,   salt TEXT NOT NULL,   class_key TEXT DEFAULT 'discovery',   xp INTEGER DEFAULT 0,   level INTEGER DEFAULT 1,   streak INTEGER DEFAULT 0,   goal INTEGER DEFAULT 20,   timezone TEXT DEFAULT 'ist',   avatar TEXT,   onboarding_done INTEGER DEFAULT 0,   detection_done INTEGER DEFAULT 0,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS sessions (   token TEXT PRIMARY KEY,   user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS lesson_progress (   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   lesson_id TEXT NOT NULL,   done INTEGER DEFAULT 0,   best_score INTEGER DEFAULT 0,   attempts INTEGER DEFAULT 0,   seconds INTEGER DEFAULT 0,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, lesson_id) );
CREATE TABLE IF NOT EXISTS answers (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   lesson_id TEXT NOT NULL,   question_id TEXT NOT NULL,   choice INTEGER,   correct INTEGER NOT NULL,   confidence INTEGER NOT NULL,   seconds INTEGER NOT NULL,   zone TEXT NOT NULL,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS attempts (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   kind TEXT NOT NULL,   title TEXT,   score INTEGER DEFAULT 0,   total INTEGER DEFAULT 0,   confidence INTEGER DEFAULT 0,   zone TEXT,   strikes INTEGER DEFAULT 0,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS attempt_items (   attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,   question_id TEXT NOT NULL,   choice INTEGER,   correct INTEGER NOT NULL,   confidence INTEGER NOT NULL,   seconds INTEGER NOT NULL,   zone TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS notes (   user_id INTEGER NOT NULL,   lesson_id TEXT NOT NULL,   course_id TEXT NOT NULL,   body TEXT NOT NULL,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, lesson_id) );
CREATE TABLE IF NOT EXISTS bookmarks (   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   created_at TEXT NOT NULL,   PRIMARY KEY (user_id, course_id) );
CREATE TABLE IF NOT EXISTS mastery (   user_id INTEGER NOT NULL,   skill TEXT NOT NULL,   value REAL NOT NULL,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, skill) );
CREATE TABLE IF NOT EXISTS events (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   kind TEXT NOT NULL,   title TEXT NOT NULL,   meta TEXT,   tone TEXT,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS prefs (   user_id INTEGER PRIMARY KEY,   json TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS uploads (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   filename TEXT NOT NULL,   kind TEXT,   status TEXT DEFAULT 'ready',   pages INTEGER DEFAULT 0,   course_id TEXT,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS custom_courses (   id TEXT PRIMARY KEY,   user_id INTEGER NOT NULL,   title TEXT NOT NULL,   payload TEXT NOT NULL,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS earned_badges (   user_id INTEGER NOT NULL,   badge_id TEXT NOT NULL,   created_at TEXT NOT NULL,   PRIMARY KEY (user_id, badge_id) );
`;
var ALTERS = [
  "ALTER TABLE uploads ADD COLUMN course_id TEXT",
  "ALTER TABLE users ADD COLUMN onboarding_done INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN detection_done INTEGER DEFAULT 0"
];
var schemaPromise = null;
function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await DB.exec(SCHEMA);
      for (const sql of ALTERS) {
        try {
          await DB.exec(sql);
        } catch {
        }
      }
      await DB.exec("UPDATE users SET detection_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)");
      await DB.exec("UPDATE users SET onboarding_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)");
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

// worker/auth.js
var enc = new TextEncoder();
var toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
var fromHex = (hex) => {
  const s = String(hex || "");
  const out = new Uint8Array(Math.floor(s.length / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};
var randomHex = (bytes) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toHex(buf);
};
var ITERATIONS = 25e3;
async function derive(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: ITERATIONS },
    key,
    256
  );
  return toHex(bits);
}
async function hashPassword(password, salt = randomHex(16)) {
  const hash = await derive(password, salt);
  return { hash, salt };
}
async function verifyPassword(password, salt, hash) {
  const mine = await derive(password, salt);
  const a = String(mine);
  const b = String(hash || "");
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function createSession(userId) {
  const token = randomHex(24);
  await run("INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)", token, userId, now());
  return token;
}
async function userFromRequest(request) {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const row = await one(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
    token
  );
  return row || null;
}

// server/content/tracks/python.js
var q = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var python_default = [
  {
    id: "py-vars",
    title: "Variables, numbers and types",
    level: "Beginner",
    minutes: 10,
    intro: "A Python name points to an object. The object has a type, and the type decides what the operators do. Numbers, strings and booleans are immutable: an operation returns a new object.",
    points: ["`/` always returns a float. `//` returns the floor of the division.", "A name has no type. The object it points to has one.", '`bool(0)`, `bool("")` and `bool([])` are False; other values are True.'],
    code: 'half = 7 / 2      # 3.5\ndiv = 7 // 2      # 3\nlabel = "5" * 2   # "55"',
    questions: [
      q("py-var-q1", "easy", "What type does 7 / 2 return?", ["float", "int", "str", "bool"], 0, "The single slash divides and returns a float."),
      q("py-var-q2", "easy", 'What is the value of "5" * 2?', ['"55"', "10", "7", "TypeError"], 0, "String times int repeats the string."),
      q("py-var-q3", "easy", "What does bool(0) return?", ["False", "True", "0", "None"], 0, "Zero is falsy in Python."),
      q("py-var-q4", "easy", "What is 10 // 3?", ["3", "3.33", "4", "1"], 0, "Floor division drops the remainder."),
      q("py-var-q5", "easy", 'What is int("12") + 1?', ["13", '"121"', "121", "TypeError"], 0, "int() converts the text to a number before the add."),
      q("py-var-q6", "medium", "Which type is mutable?", ["list", "tuple", "str", "int"], 0, "A list can change in place. The others cannot."),
      q("py-var-q7", "medium", "After a, b = 1, 2 then a, b = b, a, what is a?", ["2", "1", "None", "Error"], 0, "The right side is evaluated first, then both names are bound."),
      q("py-var-q8", "medium", "What does type(None) return?", ["NoneType", "null", "None", "object"], 0, "None has its own type, NoneType."),
      q("py-var-q9", "medium", "What is 2 ** 3?", ["8", "6", "9", "5"], 0, "The double star is power."),
      q("py-var-q10", "hard", "Which name is valid Python?", ["user_2", "2user", "class", "my-var"], 0, "A name can hold letters, digits and underscores, but cannot start with a digit.")
    ]
  },
  {
    id: "py-strings",
    title: "Strings and formatting",
    level: "Beginner",
    minutes: 11,
    intro: "A string is an immutable sequence of characters. Slicing copies a part of it. An f-string puts expressions into the text at run time.",
    points: ["`s[a:b]` includes index a and excludes index b.", "`.split()` makes a list. `.join()` makes a string.", "An f-string runs its expressions when the string is built."],
    code: 'name = "Ada"\nline = f"{name} scored {2 + 3}"\nparts = "a,b".split(",")',
    questions: [
      q("py-str-q1", "easy", 'What is "hello"[1:3]?', ['"el"', '"ell"', '"he"', '"lo"'], 0, "Index 1 is included and index 3 is excluded."),
      q("py-str-q2", "easy", 'What does "Hi".upper() return?', ['"HI"', '"hi"', '"Hi"', "True"], 0, "upper() returns a new string in capitals."),
      q("py-str-q3", "easy", 'What is f"{2 + 3}"?', ['"5"', '"2 + 3"', "5", "Error"], 0, "The braces hold an expression, and its value becomes text."),
      q("py-str-q4", "easy", 'What does "a,b".split(",") return?', ['["a", "b"]', '"a b"', '("a", "b")', '"a,b"'], 0, "split() cuts the text at each separator."),
      q("py-str-q5", "easy", 'What does "  x ".strip() return?', ['"x"', '" x"', '"  x "', '"x "'], 0, "strip() removes spaces from both ends."),
      q("py-str-q6", "medium", 'What does "abc".find("d") return?', ["-1", "0", "None", "Error"], 0, "find() returns -1 when the text is absent."),
      q("py-str-q7", "medium", 'What is "ab" * 3?', ['"ababab"', '"ab3"', '"aaabbb"', "Error"], 0, "Repetition copies the whole string."),
      q("py-str-q8", "medium", 'What does ",".join(["a", "b"]) return?', ['"a,b"', '["a,b"]', '"ab"', '"a b"'], 0, "join() puts the separator between the items."),
      q("py-str-q9", "medium", 'What is "Python".startswith("Py")?', ["True", "False", "1", "Error"], 0, "The check is case sensitive and the prefix matches."),
      q("py-str-q10", "hard", 'What does "a-b-c".replace("-", "_") return?', ['"a_b_c"', '"abc"', '"a-b_c"', '"a_b-c"'], 0, "replace() changes every match by default.")
    ]
  },
  {
    id: "py-lists",
    title: "Lists and list comprehensions",
    level: "Beginner",
    minutes: 12,
    intro: "A list comprehension builds a new list from an existing iterable in one expression. The shape is `[expression for item in iterable if condition]`. The result is always a new list.",
    points: ["The output expression runs once per item that passes the filter.", "A comprehension has its own scope in Python 3, so loop variables do not leak.", "Use a comprehension for a simple transform. Use a loop when you need several statements."],
    code: "squares = [n * n for n in range(4)]\nodds = [n for n in range(6) if n % 2]\nlookup = {k: v for k, v in pairs}",
    questions: [
      q("py-lists-q1", "easy", "What does [n * n for n in range(4)] return?", ["[0, 1, 4, 9]", "[1, 4, 9, 16]", "[0, 1, 2, 3]", "[1, 2, 3, 4]"], 0, "range(4) gives 0, 1, 2, 3, and each value is squared."),
      q("py-lists-q2", "easy", "What does [n for n in range(6) if n % 2] return?", ["[1, 3, 5]", "[0, 2, 4]", "[1, 2, 3, 4, 5]", "[0, 1, 2, 3, 4, 5]"], 0, "A non-zero remainder is truthy, so the filter keeps the odd numbers."),
      q("py-lists-q3", "easy", "What is [1, 2, 3][-1]?", ["3", "1", "0", "Error"], 0, "A negative index counts from the end."),
      q("py-lists-q4", "easy", "What does len([1, 2, 3]) return?", ["3", "2", "4", "1"], 0, "len() counts the items."),
      q("py-lists-q5", "medium", "Which loop matches [x * 2 for x in data if x > 0]?", ["out = []\nfor x in data:\n    if x > 0:\n        out.append(x * 2)", "out = []\nfor x in data:\n    out.append(x * 2 if x > 0)", "out = [x * 2 for x in data]\nout = [x for x in out if x > 0]", "out = []\nfor x in data:\n    if x > 0: out = x * 2"], 0, "The filter runs before the multiply, and each passing item is appended."),
      q("py-lists-q6", "medium", "What is the difference between [x * 2 for x in data] and (x * 2 for x in data)?", ["The first returns a list. The second returns a generator that is lazy.", "The second returns a tuple of all values.", "They are the same, but the second is faster for small data.", "The second runs the expression twice per item."], 0, "Round brackets create a generator expression, which produces values on demand."),
      q("py-lists-q7", "medium", "What does [x for x in [1, 2, 3] if x > 1] return?", ["[2, 3]", "[1, 2]", "[3]", "[1, 2, 3]"], 0, "The filter drops the items that are not greater than one."),
      q("py-lists-q8", "medium", "Which call removes the last item of a list?", ["pop()", "push()", "shift()", "cut()"], 0, "pop() removes and returns the last item by default."),
      q("py-lists-q9", "medium", "nums = [3, 1, 2]. What does sorted(nums) return?", ["[1, 2, 3] and nums stays the same", "[3, 2, 1] and nums changes", "None", "[3, 1, 2]"], 0, "sorted() builds a new list. sort() changes the list in place."),
      q("py-lists-q10", "hard", "Why is [x for x in a if x in b] slow for big lists?", ["The membership test scans b for every item", "It copies a twice", "It sorts both lists", "It uses a generator"], 0, "A list lookup is linear, so the whole loop becomes quadratic. Use a set for b.")
    ]
  },
  {
    id: "py-dicts",
    title: "Dicts, sets and tuples",
    level: "Beginner",
    minutes: 12,
    intro: "A dict maps hashable keys to values. A set stores unique values. A tuple is an immutable sequence. A dict lookup is O(1) on average, so it is the fastest way to test membership.",
    points: ["`in` on a dict tests the keys, not the values.", "A tuple can be a dict key or a set item. A list cannot.", "`{**a, **b}` merges two dicts. Later keys win."],
    code: "counts = {}\nfor word in words:\n    counts[word] = counts.get(word, 0) + 1\nunique = set(words)",
    questions: [
      q("py-dict-q1", "easy", 'What does {"a": 1}.get("b") return?', ["None", "0", "KeyError", "False"], 0, "get() returns None when the key is absent."),
      q("py-dict-q2", "easy", "What does len({1, 1, 2}) return?", ["2", "3", "1", "Error"], 0, "A set keeps unique values only."),
      q("py-dict-q3", "easy", 'What does "a" in {"a": 1} test?', ["A key", "A value", "A pair", "The length"], 0, "Membership on a dict tests the keys."),
      q("py-dict-q4", "easy", "Which type is immutable?", ["tuple", "list", "dict", "set"], 0, "A tuple cannot be changed after it is built."),
      q("py-dict-q5", "medium", 'What is {"a": 1}["b"]?', ["KeyError", "None", "0", "False"], 0, "Square brackets raise an error for a missing key. Use get() to avoid it."),
      q("py-dict-q6", "medium", "What does {**a, **b} do?", ["Builds one dict with the keys of both", "Makes a set of both keys", "Raises an error", "Copies only the keys"], 0, "The double star unpacks each dict into a new one."),
      q("py-dict-q7", "medium", "Which value can be a dict key?", ["(1, 2)", "[1, 2]", "{1, 2}", '{"x": 1}'], 0, "Only hashable values can be keys. A tuple of numbers is hashable."),
      q("py-dict-q8", "medium", "What does [1, 2] + [3] return?", ["[1, 2, 3]", "[1, 2][3]", "Error", "(1, 2, 3)"], 0, "Adding lists joins them into a new list."),
      q("py-dict-q9", "hard", "Why is a dict lookup faster than a list search?", ["It uses a hash to jump to the value", "It keeps items sorted", "It caches every result", "It scans from the middle"], 0, "The hash gives the bucket directly, so no scan is needed."),
      q("py-dict-q10", "hard", "What does dict.items() give you?", ["Pairs of key and value", "Only the keys", "Only the values", "A sorted list"], 0, "items() yields (key, value) pairs, which you can unpack in a loop.")
    ]
  },
  {
    id: "py-control",
    title: "Control flow and loops",
    level: "Beginner",
    minutes: 11,
    intro: "`if`, `elif` and `else` choose a branch. `for` walks an iterable. `while` repeats until a condition is false. `break` leaves a loop early, and `continue` moves to the next item.",
    points: ["`range(3)` gives 0, 1, 2 and stops before the end value.", "The `else` block of a loop runs only when the loop ends without a break.", "Every branch of an `if` chain is tested top to bottom until one is true."],
    code: 'for n in range(1, 6):\n    if n == 4:\n        break\nelse:\n    print("no break")',
    questions: [
      q("py-ctl-q1", "easy", "What values does range(3) give?", ["0, 1, 2", "1, 2, 3", "0, 1, 2, 3", "1, 2"], 0, "range starts at 0 and stops before the end value."),
      q("py-ctl-q2", "easy", "What does break do?", ["It leaves the loop at once", "It skips one item", "It restarts the loop", "It ends the program"], 0, "break exits the nearest loop."),
      q("py-ctl-q3", "easy", "When is `if x:` false?", ["When x is 0 or empty", "When x is a string", "When x is negative", "When x is a list"], 0, "Zero, empty values and None are falsy."),
      q("py-ctl-q4", "easy", "What is the last value of i in for i in range(1, 4)?", ["3", "4", "2", "1"], 0, "The loop stops before 4."),
      q("py-ctl-q5", "medium", "What does continue do?", ["It moves to the next item", "It leaves the loop", "It repeats the same item", "It stops the program"], 0, "continue skips the rest of the body for this item."),
      q("py-ctl-q6", "medium", "When does the else block of a for loop run?", ["When the loop ends without a break", "After every item", "Only when the loop is empty", "When a break runs"], 0, "The else runs on normal completion."),
      q("py-ctl-q7", "medium", "What is `x = 5 if ok else 0`?", ["A conditional expression", "A syntax error", "A function call", "A loop"], 0, "It picks one of two values in one line."),
      q("py-ctl-q8", "medium", "What does pass do?", ["Nothing, it keeps the syntax valid", "It exits the function", "It raises an error", "It repeats the block"], 0, "pass is a placeholder statement."),
      q("py-ctl-q9", "hard", "What is the last value of range(0, 10, 2)?", ["8", "10", "9", "0"], 0, "The step of 2 stops before 10, so the last value is 8."),
      q("py-ctl-q10", "hard", "Why does an elif chain stop at the first true branch?", ["The rest of the chain is skipped", "All branches run", "The chain runs in reverse", "It raises an error"], 0, "Only one branch of an if/elif chain runs.")
    ]
  },
  {
    id: "py-functions",
    title: "Functions, scope and closures",
    level: "Intermediate",
    minutes: 13,
    intro: "Python looks names up in local, enclosing, global and built-in order (LEGB). A closure is an inner function that keeps a live reference to a name in the enclosing scope, not a copy of its value.",
    points: ["Default arguments are evaluated once, at definition time.", "A lambda inside a loop closes over the loop variable, not its current value.", "Use `nonlocal` to assign to a name from the enclosing function."],
    code: "def counter():\n    n = 0\n    def inc():\n        nonlocal n\n        n += 1\n        return n\n    return inc",
    questions: [
      q("py-fn-q1", "easy", "What does nonlocal allow inside a nested function?", ["It assigns to a name that belongs to the enclosing function.", "It makes a variable global for the module.", "It creates a constant.", "It deletes the outer variable."], 0, "nonlocal binds to the nearest enclosing scope, not to the module."),
      q("py-fn-q2", "easy", "What does *args collect?", ["Extra positional arguments as a tuple", "Extra keyword arguments as a dict", "The function name", "The default values"], 0, "The star collects the remaining positional arguments."),
      q("py-fn-q3", "easy", "What does a function return when it has no return statement?", ["None", "0", "An empty string", "Error"], 0, "A missing return gives None."),
      q("py-fn-q4", "medium", "What do the three calls return? fns = [lambda: i for i in range(3)]; [f() for f in fns]", ["[2, 2, 2]", "[0, 1, 2]", "[0, 0, 0]", "[3, 3, 3]"], 0, "All lambdas share the same cell, and i is 2 after the loop."),
      q("py-fn-q5", "medium", "Why is def add(item, bucket=[]) risky?", ["The default list is created once and shared between calls.", "A list cannot be a default value.", "It raises TypeError on the second call.", "It copies the list on every call."], 0, "Mutating the shared default makes state leak between calls."),
      q("py-fn-q6", "medium", "What does **kwargs collect?", ["Extra keyword arguments as a dict", "Extra positional arguments as a tuple", "The first two arguments", "The return value"], 0, "The double star collects named arguments."),
      q("py-fn-q7", "medium", "In what order does Python look up a name?", ["Local, enclosing, global, built-in", "Global, local, built-in, enclosing", "Built-in, global, local, enclosing", "Alphabetical"], 0, "The order is LEGB."),
      q("py-fn-q8", "hard", "What does functools.partial(f, 10) return?", ["A new callable with 10 fixed as the first argument.", "The result of calling f with 10.", "A copy of f with no arguments.", "A generator over the arguments of f."], 0, "partial stores the bound arguments and calls f with them later."),
      q("py-fn-q9", "hard", "With def f(x, y=2), what is f(1)?", ["It uses y = 2", "It raises an error", "It uses y = 1", "It returns None"], 0, "A default fills the missing argument."),
      q("py-fn-q10", "hard", "What is a lambda?", ["A small anonymous function", "A loop over a list", "A decorator", "A module"], 0, "A lambda is a function expression with one body expression.")
    ]
  },
  {
    id: "py-errors",
    title: "Errors and exceptions",
    level: "Intermediate",
    minutes: 11,
    intro: "An exception is a signal that a call could not do its job. Catch the narrowest type you can handle. `finally` runs on every path, including an early return. `raise ... from ...` keeps the original cause in the traceback.",
    points: ["except Exception does not catch KeyboardInterrupt or SystemExit.", "A context manager runs __exit__ even when the body raises.", "Re-raising with `raise` keeps the original traceback."],
    code: 'try:\n    data = json.loads(raw)\nexcept json.JSONDecodeError as e:\n    raise ValueError("Bad payload") from e\nfinally:\n    close_quietly()',
    questions: [
      q("py-err-q1", "easy", "When does a finally block run?", ["On every exit path: success, error and early return.", "Only when an exception is raised.", "Only when no exception is raised.", "Only after the function returns."], 0, "finally runs before the function leaves, whatever the reason."),
      q("py-err-q2", "easy", "What does a with block call on the object?", ["__enter__ and then __exit__.", "__init__ and then __del__.", "__call__ twice.", "__iter__ and __next__."], 0, "That pair makes up the context manager protocol."),
      q("py-err-q3", "easy", 'Which error does int("abc") raise?', ["ValueError", "TypeError", "KeyError", "IndexError"], 0, "The type is right but the value cannot be converted."),
      q("py-err-q4", "easy", "Which error does 1 / 0 raise?", ["ZeroDivisionError", "ValueError", "TypeError", "OverflowError"], 0, "Division by zero has its own error."),
      q("py-err-q5", "medium", "Should you catch Exception to stop a Ctrl+C abort?", ["No. KeyboardInterrupt is a BaseException, not an Exception.", "Yes. Exception covers every error.", "Yes, if you also use finally.", "No, because Exception is not a class."], 0, "Catching Exception leaves BaseException signals such as Ctrl+C alone."),
      q("py-err-q6", "medium", 'What does `raise ValueError("Bad") from e` add?', ["It chains the new error to the original cause.", "It hides the original error from the traceback.", "It retries the block once.", "It converts the error into a warning."], 0, "The cause chain keeps the root error visible in the traceback."),
      q("py-err-q7", "medium", "Which error does a missing dict key raise with square brackets?", ["KeyError", "IndexError", "ValueError", "NameError"], 0, "dict[missing] raises KeyError."),
      q("py-err-q8", "medium", "What is the base class for your own exceptions?", ["Exception", "BaseException", "object", "Error"], 0, "Derive from Exception, not BaseException."),
      q("py-err-q9", "hard", "Why is a bare `except:` a bad idea?", ["It also catches exit signals and hides bugs", "It is a syntax error", "It runs twice", "It cannot be inside a function"], 0, "A bare except catches everything, including Ctrl+C."),
      q("py-err-q10", "hard", 'What does `assert cond, "msg"` do?', ["Raises AssertionError when cond is false", "Prints the message always", "Exits the program", "Returns False"], 0, "assert is a debug check, and it is removed with -O.")
    ]
  },
  {
    id: "py-gen",
    title: "Iterators and generators",
    level: "Advanced",
    minutes: 14,
    intro: "A generator produces one value per call to next(). It holds its state between calls and uses the same memory for one item, not the whole sequence. That is why a generator pipeline can stream a 10 GB file.",
    points: ["next() on a finished generator raises StopIteration.", "A generator function returns a generator object as soon as it is called. Its body does not run yet.", "A generator can be consumed once. Materialise it with list() only when you need the values twice."],
    code: 'def read_lines(path):\n    with open(path) as f:\n        for line in f:\n            yield line.strip()\n\ntotal = sum(len(l) for l in read_lines("big.txt"))',
    questions: [
      q("py-gen-q1", "easy", "What happens when you call next() on an exhausted generator?", ["It raises StopIteration.", "It returns None.", "It restarts from the first item.", "It returns an empty list."], 0, "StopIteration marks the end of the iterator protocol."),
      q("py-gen-q2", "easy", "How much memory does a generator use while it streams a file?", ["About one item at a time.", "Memory grows with the file size.", "Memory equals the whole file size.", "It uses no memory at all."], 0, "Values are produced on demand, so peak memory stays flat."),
      q("py-gen-q3", "easy", "Which keyword turns a function into a generator?", ["yield", "return", "async", "lambda"], 0, "A function with yield returns a generator."),
      q("py-gen-q4", "medium", "What does sum(x * x for x in range(3)) evaluate to?", ["5", "9", "3", "6"], 0, "The values are 0, 1 and 4, so the sum is 5."),
      q("py-gen-q5", "medium", "What does iter([1, 2]) return?", ["An iterator over the list", "A copy of the list", "The first item", "A generator function"], 0, "iter() returns the iterator that yields the items."),
      q("py-gen-q6", "medium", "A 10M-row file must be filtered and counted. Which version has the lowest peak memory?", ['sum(1 for l in f if l.startswith("#"))', 'len([l for l in f if l.startswith("#")])', 'rows = list(f)\nlen([l for l in rows if l.startswith("#")])', "rows = f.readlines()\nlen(rows)"], 0, "The generator counts while it reads, so the whole file is never held in memory."),
      q("py-gen-q7", "medium", 'What does enumerate(["a", "b"]) yield?', ['(0, "a") and (1, "b")', '"a" and "b"', '(1, "a") and (2, "b")', "A dict"], 0, "enumerate pairs each item with its index."),
      q("py-gen-q8", "hard", 'What does zip([1, 2, 3], ["a", "b"]) produce?', ["Two pairs, and the extra number is dropped", "Three pairs with None", "An error", "A dict"], 0, "zip stops at the shortest input."),
      q("py-gen-q9", "hard", "What is list(gen) on an already used generator?", ["An empty list", "The same list again", "An error", "A list of None"], 0, "The generator is exhausted, so nothing is left."),
      q("py-gen-q10", "hard", "Why does a generator body not run when you call the function?", ["The call only builds the generator object", "The body is cached", "The body runs in a thread", "It runs on the first print"], 0, "Execution starts at the first next() call.")
    ]
  },
  {
    id: "py-oop",
    title: "Classes and objects",
    level: "Advanced",
    minutes: 13,
    intro: "A class groups data and behaviour. `__init__` sets up a new instance. A class attribute is shared, an instance attribute belongs to one object. Inheritance lets a subclass reuse and extend a parent.",
    points: ["`self` is the instance that received the call.", "super() calls the parent version of a method.", "A leading underscore marks an internal name. A double underscore triggers name mangling."],
    code: 'class Account:\n    rate = 0.05\n    def __init__(self, owner):\n        self.owner = owner\n    def label(self):\n        return f"{self.owner}"',
    questions: [
      q("py-oop-q1", "easy", "When does __init__ run?", ["When a new instance is created", "When the class is imported", "When a method is called", "When the object is deleted"], 0, "__init__ sets up each new instance."),
      q("py-oop-q2", "easy", "What does self point to?", ["The instance that received the call", "The class", "The module", "The parent class"], 0, "self is the first argument of an instance method."),
      q("py-oop-q3", "easy", "Which syntax makes Dog inherit from Animal?", ["class Dog(Animal):", "class Dog extends Animal:", "class Dog: Animal", "inherit Dog(Animal)"], 0, "The parent goes in brackets after the class name."),
      q("py-oop-q4", "easy", "What does isinstance(d, Dog) check?", ["That d is a Dog or a subclass instance", "That d is the class itself", "That d has a name", "That d is mutable"], 0, "isinstance() walks the class hierarchy."),
      q("py-oop-q5", "medium", "What is a class attribute?", ["A value shared by all instances", "A value copied to each instance", "A method with no self", "A private constant"], 0, "It lives on the class, so all instances see it."),
      q("py-oop-q6", "medium", "What does super() do?", ["Calls the parent version of a method", "Creates a new class", "Copies the instance", "Deletes the parent"], 0, "super() finds the next method in the MRO."),
      q("py-oop-q7", "medium", "What is __str__ for?", ["A readable text form of the object", "The memory address", "The class name", "Sorting the object"], 0, "print() uses __str__."),
      q("py-oop-q8", "medium", "What does the @property decorator do?", ["Lets a method be read like an attribute", "Makes the attribute private", "Caches the value", "Makes it writable only"], 0, "The method runs on access, without brackets."),
      q("py-oop-q9", "hard", "Which method controls equality with ==?", ["__eq__", "__cmp__", "__hash__", "__same__"], 0, "__eq__ decides the result of ==."),
      q("py-oop-q10", "hard", "Why keep instance attributes small?", ["Each object pays for its own copy", "Python limits them to ten", "They block inheritance", "They cannot be changed"], 0, "Shared data belongs on the class to save memory.")
    ]
  },
  {
    id: "py-advanced",
    title: "Async, typing and performance",
    level: "Advanced",
    minutes: 15,
    intro: "`async def` defines a coroutine. `await` gives control back to the event loop while it waits. Type hints do not change run time; they document intent and let tools check it. `lru_cache` stores results of pure calls.",
    points: ["A coroutine must be awaited, or it never runs.", "asyncio.gather starts several coroutines together.", "A cache is safe only when the function is pure and the arguments are hashable."],
    code: "async def load(ids):\n    return await asyncio.gather(*(fetch(i) for i in ids))\n\n@lru_cache(maxsize=128)\ndef fib(n):\n    return n if n < 2 else fib(n - 1) + fib(n - 2)",
    questions: [
      q("py-adv-q1", "easy", "What does an async function return when called?", ["A coroutine object", "The final value", "A thread", "A generator"], 0, "The call builds a coroutine. await runs it."),
      q("py-adv-q2", "easy", "What does the with statement guarantee?", ["The file is closed even on error", "The file is read twice", "The file is locked", "The file is cached"], 0, "__exit__ runs on every exit path."),
      q("py-adv-q3", "easy", "What does list[int] mean in a type hint?", ["A list of integers", "A list with one integer", "An integer list class", "A tuple"], 0, "The brackets give the item type."),
      q("py-adv-q4", "medium", "What does await do?", ["It waits for the coroutine and yields control", "It blocks the whole program", "It starts a new process", "It retries the call"], 0, "Other tasks can run while this one waits."),
      q("py-adv-q5", "medium", "What does asyncio.gather do?", ["Runs several coroutines together", "Runs them one by one", "Cancels them", "Sorts the results"], 0, "gather schedules all of them and returns their results."),
      q("py-adv-q6", "medium", "What does @dataclass add to a class?", ["__init__ and __repr__ from the fields", "A database table", "Automatic caching", "A thread pool"], 0, "dataclass writes the common methods for you."),
      q("py-adv-q7", "medium", "What is the average cost of a dict lookup?", ["O(1)", "O(n)", "O(log n)", "O(n log n)"], 0, "The hash points to the bucket directly."),
      q("py-adv-q8", "hard", "What does the GIL allow?", ["One thread runs Python bytecode at a time", "Two threads run bytecode together", "No threads at all", "Automatic parallelism for pure Python"], 0, "Threads help with I/O, not with pure Python CPU work."),
      q("py-adv-q9", "hard", "What does @lru_cache require from the function?", ["Pure output for the same arguments", "A database connection", "A fixed return type", "No arguments"], 0, "The cache returns the stored result and skips the body."),
      q("py-adv-q10", "hard", 'Why use if __name__ == "__main__"?', ["To run the block only when the file is executed directly", "To import the module twice", "To skip the module", "To start a server"], 0, "An import does not run the block.")
    ]
  }
];

// server/content/tracks/js.js
var q2 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var js_default = [
  {
    id: "js-basics",
    title: "Variables, types and equality",
    level: "Beginner",
    minutes: 10,
    intro: "`const` binds a name once, `let` allows a new value, and `var` is the old function-scoped form. `===` compares value and type without conversion. `==` converts first, so it hides mistakes.",
    points: ['`typeof null` is "object", an old language bug.', "`const` stops rebinding, not mutation of an object.", "Use `===` unless you have a clear reason for `==`."],
    code: 'const user = { name: "Ada" }\nlet count = 0\ncount += 1\nconsole.log(1 === "1")   // false',
    questions: [
      q2("js-b-q1", "easy", "Which keyword stops a name from being rebound?", ["const", "let", "var", "static"], 0, "const locks the binding, not the object contents."),
      q2("js-b-q2", "easy", 'What is the value of 1 === "1"?', ["false", "true", "0", "TypeError"], 0, "Strict equality compares type as well as value."),
      q2("js-b-q3", "easy", "What is typeof null?", ['"object"', '"null"', '"undefined"', '"number"'], 0, "This is a long-standing bug in the language."),
      q2("js-b-q4", "easy", "What does let allow that const does not?", ["Rebinding the name", "Changing an object", "Block scope", "Hoisting"], 0, "A let name can point to a new value."),
      q2("js-b-q5", "medium", "What is the result of [] + {}?", ['"[object Object]"', "0", "undefined", "An error"], 0, "Both sides become strings, then join."),
      q2("js-b-q6", "medium", "What does NaN === NaN return?", ["false", "true", "NaN", "Error"], 0, "NaN is not equal to anything, even itself."),
      q2("js-b-q7", "medium", "What is the difference between null and undefined?", ["undefined means no value was set, null is a set empty value", "They are the same", "null is a number", "undefined is a string"], 0, "undefined comes from missing values. null is deliberate."),
      q2("js-b-q8", "medium", "What does const obj = {}; obj.x = 1 do?", ["It works, the object changes", "It throws", "It clones the object", "It freezes the object"], 0, "const does not prevent property changes."),
      q2("js-b-q9", "hard", "What is 0.1 + 0.2 === 0.3?", ["false", "true", "NaN", "An error"], 0, "Binary floats cannot store these decimals exactly."),
      q2("js-b-q10", "hard", "Why is var risky inside a loop?", ["It has function scope, shared by every step", "It is slower", "It cannot hold numbers", "It is block scoped"], 0, "Every timer or closure sees the final value.")
    ]
  },
  {
    id: "js-functions",
    title: "Functions, scope and closures",
    level: "Beginner",
    minutes: 12,
    intro: "A closure is a function plus the scope where it was created. The function keeps that scope alive after the outer call returns. `let` creates a new binding for each loop step, `var` creates one binding per function.",
    points: ["Closures keep a reference to the variable, not a copy of its value.", "Block scope comes from let and const, not from var.", "An arrow function has no own this, arguments or super."],
    code: "const makeCounter = () => {\n  let n = 0\n  return () => ++n\n}",
    questions: [
      q2("js-f-q1", "easy", "What does a closure keep alive?", ["The scope where the function was created.", "Only the function arguments.", "A deep copy of every local value.", "The global object only."], 0, "The inner function holds a link to the scope, so the bindings stay alive."),
      q2("js-f-q2", "easy", "What does a function return without a return statement?", ["undefined", "null", "0", "An error"], 0, "A missing return gives undefined."),
      q2("js-f-q3", "easy", "What does an arrow function NOT have?", ["Its own this.", "A return value.", "Parameters.", "A call site."], 0, "An arrow function uses the this of the surrounding scope."),
      q2("js-f-q4", "medium", "With `for (var i = 0; i < 3; i++) setTimeout(() => console.log(i))`, what is printed?", ["3, 3, 3", "0, 1, 2", "0, 0, 0", "1, 2, 3"], 0, "var gives one shared binding, and it is 3 when the timers run."),
      q2("js-f-q5", "medium", "What does a default parameter do?", ["It fills a missing or undefined argument", "It throws on a missing argument", "It sets arguments.length", "It converts types"], 0, "A default applies when the argument is undefined."),
      q2("js-f-q6", "medium", "What is a rest parameter in function f(...items)?", ["An array of the remaining arguments", "The first argument", "A copy of this", "A promise"], 0, "The spread collects the arguments into an array."),
      q2("js-f-q7", "medium", "Why does `const adders = Array.from({length: 3}, (_, i) => () => i)` return 0, 1, 2?", ["The callback parameter i is a new binding per call.", "Array.from copies the values.", "Arrow functions cannot close over let.", "The loop is asynchronous."], 0, "Each call of the callback has its own i binding."),
      q2("js-f-q8", "hard", "What is a pure function?", ["The same output for the same input, with no side effects", "A function with no arguments", "A function that returns an object", "A function with one line"], 0, "It does not read or change outside state."),
      q2("js-f-q9", "hard", "What does a higher-order function do?", ["It takes or returns another function", "It runs in a worker", "It has no arguments", "It is always async"], 0, "Functions are values in JavaScript."),
      q2("js-f-q10", "hard", "What does an IIFE do?", ["Runs at once and keeps its scope private", "Runs later", "Creates a class", "Returns a promise"], 0, "A function expression in brackets runs immediately.")
    ]
  },
  {
    id: "js-arrays",
    title: "Arrays and iteration",
    level: "Beginner",
    minutes: 11,
    intro: "map, filter and reduce return new values. forEach returns undefined. sort and reverse change the array in place. The default sort compares strings, so numbers can land in the wrong order.",
    points: ["sort() with no comparator converts items to strings.", "Copy before sorting when the original must not change: [...items].sort().", "reduce takes one accumulator and one current value per step."],
    code: "const nums = [1, 10, 2]\nnums.sort()                  // [1, 10, 2]\n[...nums].sort((a, b) => a - b) // [1, 2, 10]",
    questions: [
      q2("js-arr-q1", "easy", "What does forEach return?", ["undefined", "A new array", "The original array", "A number"], 0, "forEach is for side effects only."),
      q2("js-arr-q2", "easy", "Which method builds a new array of the same length?", ["map", "filter", "find", "some"], 0, "map changes each item and keeps the length."),
      q2("js-arr-q3", "easy", "What does [10, 20, 30].length return?", ["3", "2", "30", "10"], 0, "length counts the items."),
      q2("js-arr-q4", "medium", "What does [1, 10, 2].sort() produce?", ["[1, 10, 2]", "[1, 2, 10]", "[10, 2, 1]", "[2, 1, 10]"], 0, 'The default comparator sorts the string forms, so "10" comes before "2".'),
      q2("js-arr-q5", "medium", "Which call does not mutate the source array?", ["items.filter(Boolean)", "items.sort()", "items.reverse()", "items.splice(0, 1)"], 0, "filter builds a new array. The other three change the original."),
      q2("js-arr-q6", "medium", "What does [1, 2, 3].reduce((a, b) => a + b, 10) return?", ["16", "6", "13", "10"], 0, "The accumulator starts at 10, then 10+1+2+3 = 16."),
      q2("js-arr-q7", "medium", "What does find return when nothing matches?", ["undefined", "null", "-1", "An empty array"], 0, "find returns undefined, findIndex returns -1."),
      q2("js-arr-q8", "hard", "Which method changes the array in place?", ["splice", "slice", "concat", "map"], 0, "splice inserts or removes items in the original."),
      q2("js-arr-q9", "hard", "What does [1, 2, 3].flatMap(x => [x, x]) give?", ["[1, 1, 2, 2, 3, 3]", "[[1, 1], [2, 2], [3, 3]]", "[1, 2, 3]", "An error"], 0, "flatMap maps and then flattens one level."),
      q2("js-arr-q10", "hard", "Why does `items.map(async f)` return promises?", ["map keeps the return value of each call", "map waits for the result", "map only works on numbers", "It runs in parallel"], 0, "An async function always returns a promise.")
    ]
  },
  {
    id: "js-objects",
    title: "Objects, spread and destructuring",
    level: "Beginner",
    minutes: 11,
    intro: "An object groups named values. The spread copies the own enumerable properties into a new object. Destructuring reads properties into names in one statement. A copy of an object is shallow.",
    points: ["`{...a, b: 2}` makes a new object, so later keys win.", "A shallow copy still shares nested objects.", "`Object.keys`, `values` and `entries` turn an object into an array."],
    code: "const base = { a: 1 }\nconst next = { ...base, b: 2 }\nconst { a, b } = next",
    questions: [
      q2("js-o-q1", "easy", "What does {...a, b: 2} build?", ["A new object with the keys of a and b", "A copy of a only", "An array", "A reference to a"], 0, "The spread copies the keys into a new object."),
      q2("js-o-q2", "easy", "How do you read the name property from user?", ["user.name", "user->name", "user[name]", "name(user)"], 0, "Dot access reads a fixed property."),
      q2("js-o-q3", "easy", "What does Object.keys({a: 1}) return?", ['["a"]', "[1]", '["a", 1]', "1"], 0, "keys() gives the property names."),
      q2("js-o-q4", "medium", 'What does const { name = "Guest" } = user do?', ['Uses "Guest" when name is undefined', "Renames name to Guest", "Throws when name is missing", "Copies the whole user"], 0, "A default applies to an undefined property."),
      q2("js-o-q5", "medium", "Is a spread copy deep?", ["No, nested objects are still shared", "Yes, every level is copied", "Only arrays are copied", "Only if the object is frozen"], 0, "The copy is shallow, so nested objects are the same references."),
      q2("js-o-q6", "medium", "What does Object.entries({a: 1}) return?", ['[["a", 1]]', '["a"]', "[1]", "{a: 1}"], 0, "Each entry is a pair of key and value."),
      q2("js-o-q7", "medium", "What does JSON.parse(JSON.stringify(obj)) do?", ["A deep copy, but functions and dates are lost", "A shallow copy", "Nothing", "Freezes the object"], 0, "It serialises and parses, so only JSON values survive."),
      q2("js-o-q8", "hard", "Why is `delete obj.x` often the wrong choice?", ["It can deoptimise the object shape", "It throws in strict mode", "It deletes the whole object", "It only works on arrays"], 0, "Engines keep objects fast when their shape is stable."),
      q2("js-o-q9", "hard", "What does optional chaining user?.name do when user is null?", ["It returns undefined", "It throws TypeError", "It returns null", 'It returns ""'], 0, "The ?. stops the chain and gives undefined."),
      q2("js-o-q10", "hard", "What does Object.freeze do?", ["It stops changes to the top-level properties", "It deep-freezes nested objects", "It copies the object", "It sorts the keys"], 0, "Freeze is shallow, like the spread copy.")
    ]
  },
  {
    id: "js-strings",
    title: "Strings and numbers",
    level: "Beginner",
    minutes: 10,
    intro: 'A template literal joins text and values with `${}`. Strings are immutable, so every change returns a new string. Number parsing needs care: `parseInt` takes a radix, and `Number("")` is 0.',
    points: ["Template literals keep line breaks.", "`String(x)` and `x.toString()` differ for null and undefined.", "`Number.isNaN` is safer than the global isNaN, which converts first."],
    code: 'const line = `${user.name}: ${count}`\nconst parts = line.split(": ")\nNumber("12") + 1  // 13',
    questions: [
      q2("js-s-q1", "easy", "What does `Hi ${name}` do?", ["Joins text and the value of name", "Prints name only", "Calls a function", "Creates an array"], 0, "The braces hold an expression."),
      q2("js-s-q2", "easy", 'What does "abc".slice(1) return?', ['"bc"', '"ab"', '"abc"', '"c"'], 0, "slice starts at the given index."),
      q2("js-s-q3", "easy", 'What does "a,b".split(",") return?', ['["a", "b"]', '"a b"', '["a,b"]', "An object"], 0, "split cuts at the separator."),
      q2("js-s-q4", "easy", 'What is Number("") ?', ["0", "NaN", "undefined", "An error"], 0, "An empty string converts to zero."),
      q2("js-s-q5", "medium", 'What does "Hello".includes("ell") return?', ["true", "false", "2", "undefined"], 0, "includes tests the substring."),
      q2("js-s-q6", "medium", "Why pass a radix to parseInt?", ["To fix the base, for example 10", "To make it faster", "To return a number", "To trim spaces"], 0, "Old engines guessed the base from a leading zero."),
      q2("js-s-q7", "medium", 'What does "  x ".trim() return?', ['"x"', '" x"', '"  x "', '"x "'], 0, "trim() removes spaces from both ends."),
      q2("js-s-q8", "hard", "What does String(null) return?", ['"null"', "null", "An error", '""'], 0, "String() converts null to its text form."),
      q2("js-s-q9", "hard", 'Why is Number.isNaN("x") better than isNaN("x")?', ["It does not convert the value first", "It is faster", "It returns null", "It accepts objects"], 0, "The global isNaN converts, so it reports many false positives."),
      q2("js-s-q10", "hard", 'What does ["a", "b"].join("-") return?', ['"a-b"', '"ab"', '["a-b"]', '"a b"'], 0, "join puts the separator between the items.")
    ]
  },
  {
    id: "js-dom",
    title: "The DOM and events",
    level: "Intermediate",
    minutes: 11,
    intro: "The browser turns HTML into a tree of nodes. Events travel down to the target and bubble back up. One listener on a parent can handle clicks from many children: that is event delegation.",
    points: ["preventDefault stops the browser default. stopPropagation stops the bubble.", "querySelectorAll returns a static NodeList.", "Delegation keeps listener count low and works for new children."],
    code: "list.addEventListener('click', (e) => {\n  const row = e.target.closest('[data-id]')\n  if (row) open(row.dataset.id)\n})",
    questions: [
      q2("js-dom-q1", "easy", "What does preventDefault do?", ["It stops the browser default action.", "It stops the event bubble.", "It removes the element.", "It reloads the page."], 0, "The event still propagates; only the default behaviour is cancelled."),
      q2("js-dom-q2", "easy", "What is event delegation?", ["One parent listener handles child events.", "One listener per child.", "A listener on window only.", "A CSS rule for events."], 0, "Events bubble up, so the parent can handle them."),
      q2("js-dom-q3", "easy", "What does document.querySelector return?", ["The first matching element", "All matches", "A string", "A promise"], 0, "querySelector returns one element or null."),
      q2("js-dom-q4", "medium", "Which is true about querySelectorAll?", ["It returns a static NodeList.", "It returns a live HTMLCollection.", "It returns one element.", "It returns a string."], 0, "The list does not update when the DOM changes. Use getElementsByClassName for live lists."),
      q2("js-dom-q5", "medium", "What does e.target give you?", ["The element that started the event", "The parent listener", "The document", "The event name"], 0, "target is the origin. currentTarget is the listener."),
      q2("js-dom-q6", "medium", 'What does element.closest("[data-id]") find?', ["The nearest ancestor that matches, or the element itself", "Only a child", "The next sibling", "The document"], 0, "closest walks up from the element."),
      q2("js-dom-q7", "hard", "Why remove a listener you added to window?", ["It keeps the page and its data alive", "It slows the parser", "It cancels the render", "It changes the URL"], 0, "A live listener holds a reference, so memory is not freed."),
      q2("js-dom-q8", "hard", "What is the difference between DOMContentLoaded and load?", ["DOMContentLoaded waits for the HTML, load waits for all assets", "load fires first", "They are the same", "DOMContentLoaded waits for images"], 0, "Images and stylesheets delay load, not DOMContentLoaded."),
      q2("js-dom-q9", "hard", "What does stopPropagation do?", ["It stops the event from bubbling further", "It stops the default action", "It removes the listener", "It reloads the page"], 0, "The current handler still finishes."),
      q2("js-dom-q10", "hard", "Why batch DOM writes?", ["Each write can force a layout", "Writes are async", "The DOM is immutable", "Writes are cached"], 0, "Reads and writes mixed together cause repeated layout work.")
    ]
  },
  {
    id: "js-async",
    title: "Promises and async/await",
    level: "Intermediate",
    minutes: 13,
    intro: "A promise is a placeholder for a future value. `await` pauses only the async function that contains it. Promise.all rejects as soon as one input rejects. Unhandled rejections surface as errors, so catch them.",
    points: ["An async function always returns a promise.", "await inside a loop runs the steps one by one. Promise.all runs them at the same time.", "Promise.allSettled waits for every promise and reports each result."],
    code: "const [user, posts] = await Promise.all([\n  getUser(id),\n  getPosts(id),\n])",
    questions: [
      q2("js-as-q1", "easy", "What does an async function return?", ["A promise", "The resolved value directly", "A generator", "undefined"], 0, "The return value is wrapped in a promise."),
      q2("js-as-q2", "easy", "What does await do inside an async function?", ["It pauses that function until the promise settles.", "It blocks the whole page.", "It starts a new thread.", "It converts the promise to a callback."], 0, "Only the async function pauses. Other work continues."),
      q2("js-as-q3", "easy", "Which state is not a promise state?", ["waiting", "pending", "fulfilled", "rejected"], 0, "A promise is pending, fulfilled or rejected."),
      q2("js-as-q4", "medium", "What does Promise.all do when one input rejects?", ["It rejects with that error.", "It waits for all inputs.", "It resolves with null for that item.", "It retries the input."], 0, "Promise.all is fail-fast. Use allSettled to wait for every result."),
      q2("js-as-q5", "medium", "Which pattern fetches 5 URLs in the shortest time?", ["Promise.all(urls.map(u => fetch(u)))", "for (const u of urls) await fetch(u)", "await urls.reduce(async (p, u) => { await p; return fetch(u) }, Promise.resolve())", "urls.forEach(u => fetch(u).then(log))"], 0, "Promise.all starts all requests together."),
      q2("js-as-q6", "medium", "What does catch on a promise chain handle?", ["A rejection from an earlier step", "Only network errors", "The resolved value", "A syntax error"], 0, "catch receives the rejection reason."),
      q2("js-as-q7", "medium", "What does Promise.allSettled return?", ["One result per input with status and value or reason", "Only the fulfilled values", "The first error", "undefined"], 0, "allSettled never rejects for an input failure."),
      q2("js-as-q8", "hard", "What happens to an unhandled promise rejection?", ["It can crash the process in Node and fires an event in the browser", "It is ignored", "It becomes a resolved promise", "It retries"], 0, "Modern runtimes report it as an error."),
      q2("js-as-q9", "hard", "Why does await inside forEach not wait?", ["forEach ignores the returned promise", "await does not work in loops", "forEach is synchronous only", "Promises cannot be awaited"], 0, "Use for...of or Promise.all for a real wait."),
      q2("js-as-q10", "hard", "What does Promise.race return?", ["The result of the first promise to settle", "All results", "The last result", "An array of promises"], 0, "race follows whichever settles first.")
    ]
  },
  {
    id: "js-this",
    title: "this, prototypes and classes",
    level: "Advanced",
    minutes: 12,
    intro: "`this` comes from the call site, except in arrow functions, which use the enclosing scope. `new` creates an object, sets its prototype and runs the constructor. Class methods live on the prototype, not on each instance.",
    points: ["obj.method() sets this to obj. A bare function call sets this to undefined in strict mode.", "bind returns a new function with a fixed this.", "Instance fields cost memory per object. Prototype methods are shared."],
    code: "class Counter {\n  #n = 0\n  inc = () => ++this.#n\n}",
    questions: [
      q2("js-th-q1", "easy", "What does new do before the constructor runs?", ["It creates the object and links its prototype.", "It clones the class.", "It calls JSON.parse.", "It starts a worker."], 0, "The new object gets the prototype, then the constructor runs with this set to it."),
      q2("js-th-q2", "easy", "What does obj.method() set this to?", ["obj", "window", "undefined", "The class"], 0, "The object before the dot is the receiver."),
      q2("js-th-q3", "medium", "What does bind return?", ["A new function with this fixed.", "The bound object.", "The return value of the call.", "A promise"], 0, "bind creates a copy of the function, it does not call it."),
      q2("js-th-q4", "medium", "Where does an arrow function get this?", ["From the enclosing scope where it was created.", "From the call site.", "From the global object always.", "From the prototype chain."], 0, "Arrows capture this lexically."),
      q2("js-th-q5", "medium", "Why does a class method not appear on each instance?", ["It lives on the prototype and is shared.", "It is deleted after construction.", "It is private by default.", "It is copied lazily."], 0, "Prototype methods are shared, which keeps instances small."),
      q2("js-th-q6", "medium", "What does a static method belong to?", ["The class itself", "Each instance", "The prototype", "The module"], 0, "Call a static method on the class, not on an instance."),
      q2("js-th-q7", "hard", "What does #count mean in a class field?", ["It is a truly private field", "It is a comment", "It is a static field", "It is a getter"], 0, "The hash marks a private field the outside cannot read."),
      q2("js-th-q8", "hard", "What is on a function prototype used for with new?", ["The prototype of the new object", "The arguments list", "The function name", "The return value"], 0, "The new object links to F.prototype."),
      q2("js-th-q9", "hard", "What does a lost this look like?", ["const f = obj.method; f() gives undefined this", "f() keeps obj as this", "f() throws SyntaxError", "f() returns obj"], 0, "Detached calls lose the receiver."),
      q2("js-th-q10", "hard", "What is the difference between class and function constructors?", ["class adds strict mode and cannot be called without new", "class is faster", "class has no prototype", "They are identical"], 0, "A class body runs in strict mode.")
    ]
  },
  {
    id: "js-modules",
    title: "Modules, errors and tooling",
    level: "Advanced",
    minutes: 11,
    intro: "ES modules use `import` and `export`. Each module has its own scope and runs once. `try/catch` handles errors, but an async function needs `await` inside the try to catch a rejection. Lint and format tools catch issues before run time.",
    points: ["A default export is one value per module. Named exports allow many.", "Only runtime errors you throw or the runtime raises are catchable.", "A bundler resolves modules and removes dead code."],
    code: 'export const sum = (a, b) => a + b\nimport { sum } from "./math.js"',
    questions: [
      q2("js-m-q1", "easy", "How does a module share a value?", ["With export and import", "With a global variable", "With a cookie", "With localStorage"], 0, "ES modules use the import and export keywords."),
      q2("js-m-q2", "easy", "How many default exports can a module have?", ["One", "Two", "Any number", "None"], 0, "A module has at most one default export."),
      q2("js-m-q3", "easy", "What does throw do?", ["It raises an error", "It logs a warning", "It returns undefined", "It stops the module"], 0, "The nearest catch handles the error."),
      q2("js-m-q4", "medium", "Why does try/catch not catch a rejected fetch promise?", ["The rejection happens after the try block returns", "fetch cannot fail", "catch only handles syntax errors", "The promise is cancelled"], 0, "Use await inside the try, or add catch."),
      q2("js-m-q5", "medium", "What does a bundler do?", ["Combines modules into files the browser can load", "Runs the tests", "Formats the code", "Deploys the app"], 0, "It resolves imports and can remove unused code."),
      q2("js-m-q6", "medium", "What is a circular import?", ["Two modules that import each other", "An import with a typo", "A missing package", "A dynamic import"], 0, "Circular imports can give partially initialised modules."),
      q2("js-m-q7", "hard", "What does dynamic import() return?", ["A promise of the module", "The module directly", "A string", "undefined"], 0, "It loads the module on demand."),
      q2("js-m-q8", "hard", "What is the difference between nullish coalescing and OR?", ["?? only replaces null and undefined", "?? replaces every falsy value", "|| throws on null", "They are the same"], 0, '|| also replaces 0 and "" which is often wrong.'),
      q2("js-m-q9", "hard", "Why does a thrown string lose its stack?", ["A string is not an Error object", "Strings are immutable", "throw only accepts Error", "The stack is disabled"], 0, "Throw an Error so the stack and type travel with it."),
      q2("js-m-q10", "hard", "What does tree shaking remove?", ["Exports that nothing imports", "Comments", "Type hints", "Tests"], 0, "The bundler drops unused exports.")
    ]
  },
  {
    id: "js-eventloop",
    title: "Event loop and performance",
    level: "Advanced",
    minutes: 14,
    intro: "JavaScript runs one call stack. The event loop takes tasks from the microtask queue (promises) before the next macrotask (timers). A long synchronous function blocks rendering, so split heavy work or move it to a worker.",
    points: ["A resolved promise callback runs before setTimeout with 0 ms.", "A Web Worker runs code on another thread with no shared DOM.", "Debounce waits for quiet. Throttle limits the rate."],
    code: 'console.log("a")\nsetTimeout(() => console.log("b"), 0)\nPromise.resolve().then(() => console.log("c"))\nconsole.log("d")   // a d c b',
    questions: [
      q2("js-el-q1", "easy", "What runs first: a promise callback or a timer?", ["The promise callback", "The timer", "Both together", "The order is random"], 0, "Microtasks run before the next macrotask."),
      q2("js-el-q2", "easy", "What does a long synchronous function block?", ["Rendering and other tasks", "Only itself", "Nothing", "The network"], 0, "The one call stack cannot start other work."),
      q2("js-el-q3", "easy", "What does setTimeout(f, 0) guarantee?", ["f runs after the current task", "f runs now", "f runs in a new thread", "f runs before the promise callbacks"], 0, "It queues a macrotask with a minimum delay."),
      q2("js-el-q4", "medium", "What is the output order of the code in the lesson?", ["a d c b", "a b c d", "a c b d", "d a c b"], 0, "Sync logs first, then the microtask, then the timer."),
      q2("js-el-q5", "medium", "What does debounce do?", ["Runs the function after input stops", "Runs it on every event", "Runs it once per second", "Runs it in a worker"], 0, "The timer restarts on each call."),
      q2("js-el-q6", "medium", "What does a Web Worker share with the page?", ["Nothing directly; messages only", "The DOM", "The global scope", "The call stack"], 0, "Workers talk through postMessage."),
      q2("js-el-q7", "hard", "Why can setTimeout drift?", ["The loop runs other work before the timer", "The timer is slow", "The clock is wrong", "Timers are random"], 0, "The callback waits for a free stack."),
      q2("js-el-q8", "hard", "What does requestAnimationFrame align with?", ["The next repaint", "The next microtask", "A 1 second timer", "The network"], 0, "It runs before the browser paints."),
      q2("js-el-q9", "hard", "What does a memory leak in a listener look like?", ["A detached node stays reachable from the listener", "The CPU stays idle", "The page reloads", "The listener throws"], 0, "The reference chain keeps the old tree in memory."),
      q2("js-el-q10", "hard", "Why is JSON.parse(JSON.stringify(x)) slow for big data?", ["It copies and rebuilds every value", "It uses only strings", "It blocks the network", "It needs a worker"], 0, "The serialise and parse pass costs time and memory.")
    ]
  }
];

// server/content/tracks/dsa.js
var q3 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var dsa_default = [
  {
    id: "dsa-complexity",
    title: "Big-O and growth",
    level: "Beginner",
    minutes: 12,
    intro: "Big-O describes how work grows with input size. It ignores constant factors, so an O(n) loop with a heavy body can lose to an O(n log n) method with a small constant on real data.",
    points: ["Binary search on a sorted array is O(log n).", "A hash lookup is O(1) on average and O(n) in the worst case.", "Two nested loops over the same input are O(n\xB2)."],
    code: "for (const x of a) for (const y of b) if (x === y) found.push(x)  // O(n * m)",
    questions: [
      q3("dsa-cx-q1", "easy", "What is the complexity of binary search on a sorted array?", ["O(log n)", "O(n)", "O(n log n)", "O(1)"], 0, "Each step halves the search window."),
      q3("dsa-cx-q2", "easy", "What is the average cost of a hash map lookup?", ["O(1)", "O(log n)", "O(n)", "O(n\xB2)"], 0, "With a good hash and load factor, lookups need constant time on average."),
      q3("dsa-cx-q3", "easy", "What is the complexity of one loop over n items?", ["O(n)", "O(1)", "O(n\xB2)", "O(log n)"], 0, "The work grows with the number of items."),
      q3("dsa-cx-q4", "medium", "What is the cost of inserting at the front of a Python list of n items?", ["O(n), because the rest must shift.", "O(1), like a linked list.", "O(log n).", "O(n log n)."], 0, "The backing array shifts every element."),
      q3("dsa-cx-q5", "medium", "Two separate loops over the same array of n items cost what?", ["O(n), not O(n\xB2).", "O(n\xB2).", "O(2n log n).", "O(log n)."], 0, "Sequential loops add: O(n) + O(n) = O(n)."),
      q3("dsa-cx-q6", "medium", "Which growth is fastest for large n?", ["O(n\xB2)", "O(n log n)", "O(n)", "O(log n)"], 0, "A squared term dominates the others."),
      q3("dsa-cx-q7", "medium", "What does O(1) space mean?", ["The extra memory does not grow with input", "No memory is used", "The input is copied once", "Only integers are stored"], 0, "A few variables are fine. The count must not grow."),
      q3("dsa-cx-q8", "hard", "Why can O(n\xB2) beat O(n log n) for small n?", ["Constant factors dominate at small sizes", "Big-O is wrong", "Sorting is always slow", "Hash maps are O(n)"], 0, "Big-O describes growth, not the exact time."),
      q3("dsa-cx-q9", "hard", "What is the complexity of the code in the lesson?", ["O(n * m)", "O(n + m)", "O(n\xB2) always", "O(log n * m)"], 0, "The outer and inner loops have different sizes."),
      q3("dsa-cx-q10", "hard", "What does amortised O(1) mean for a dynamic array push?", ["Most pushes are constant, and the rare resize is shared", "Every push is free", "A push is O(n) always", "The array never resizes"], 0, "The doubling cost is spread across many pushes.")
    ]
  },
  {
    id: "dsa-arrays",
    title: "Arrays, strings and two pointers",
    level: "Beginner",
    minutes: 13,
    intro: "An array stores items in a contiguous block, so index access is O(1) and insertion in the middle is O(n). A two-pointer scan often turns an O(n\xB2) pair search into O(n).",
    points: ["Use a running total when a sum over a range repeats.", "Two pointers need a sorted or symmetric input.", "A sliding window keeps a range and updates it in O(1) per step."],
    code: "i, j = 0, len(a) - 1\nwhile i < j:\n    s = a[i] + a[j]\n    if s == target: return [i, j]\n    i, j = (i + 1, j) if s < target else (i, j - 1)",
    questions: [
      q3("dsa-ar-q1", "easy", "What is the cost of reading a[i] in an array?", ["O(1)", "O(n)", "O(log n)", "O(i)"], 0, "The address is computed from the index."),
      q3("dsa-ar-q2", "easy", "What does a two-pointer scan on a sorted array find?", ["A pair with a target sum in O(n)", "The largest item only", "A duplicate in O(n\xB2)", "The median"], 0, "Move the pointer that improves the sum."),
      q3("dsa-ar-q3", "easy", "How do you reverse a string?", ["Reverse the sequence of characters", "Sort the characters", "Hash the characters", "Add a null"], 0, "The order of characters flips."),
      q3("dsa-ar-q4", "medium", "What does a sliding window keep?", ["A range and its running value", "A copy of the array", "A sorted copy", "A hash of every item"], 0, "Add the new item and remove the old one."),
      q3("dsa-ar-q5", "medium", "Why is inserting into the middle of an array O(n)?", ["The later items must shift", "The array is sorted", "Memory is allocated", "The hash changes"], 0, "Contiguous storage needs room for the new item."),
      q3("dsa-ar-q6", "medium", "What does a prefix sum array allow?", ["A range sum in O(1)", "A faster sort", "A duplicate check", "A binary search"], 0, "Subtract two prefix values for any range."),
      q3("dsa-ar-q7", "medium", "How do you check if two strings are anagrams?", ["Compare sorted characters or character counts", "Compare the lengths only", "Compare the first letters", "Hash the whole string once"], 0, "Same multiset of characters. Length alone is too weak."),
      q3("dsa-ar-q8", "hard", "What is the in-place trick to rotate an array by k?", ["Reverse all, then reverse the two parts", "Sort then reverse", "Copy into a set", "Shift once per item"], 0, "The three reversals put each item in place."),
      q3("dsa-ar-q9", "hard", "Why does a fixed window fail on a variable condition?", ["The window size must change to stay valid", "The array is unsorted", "The sum overflows", "Two pointers cannot move"], 0, "Use a grow and shrink window instead."),
      q3("dsa-ar-q10", "hard", "What does the Dutch national flag partition do?", ["Groups three values in one pass", "Sorts all values", "Finds the median", "Reverses the array"], 0, "Three pointers split the array into three parts.")
    ]
  },
  {
    id: "dsa-hash",
    title: "Hash maps and sets",
    level: "Beginner",
    minutes: 13,
    intro: "A hash map turns a key into a bucket index with a hash function. Collisions are resolved by chaining or open addressing. The load factor controls how full the table may get before it resizes.",
    points: ["Mutable keys break equality after a mutation, so use immutable keys.", "A high load factor raises collisions and slows lookups.", "Two-sum can drop from O(n\xB2) to O(n) with one hash pass."],
    code: "seen = {}\nfor i, n in enumerate(nums):\n    if target - n in seen:\n        return [seen[target - n], i]\n    seen[n] = i",
    questions: [
      q3("dsa-hm-q1", "easy", "What is a collision?", ["Two keys map to the same bucket.", "A key with a null value.", "A table that is empty.", "A key that is not a string."], 0, "Different keys can hash to the same slot."),
      q3("dsa-hm-q2", "easy", "What does a set store?", ["Unique values", "Key and value pairs", "Sorted values", "Only strings"], 0, "A set answers membership fast."),
      q3("dsa-hm-q3", "easy", "How do you count duplicates in one pass?", ["Keep a map from value to count", "Sort the array twice", "Use two nested loops", "Compare each item to the first"], 0, "The count map is O(n) time."),
      q3("dsa-hm-q4", "medium", "Why are mutable keys dangerous?", ["Their hash can change after insert.", "They cannot be stored.", "They use more memory.", "They are slower to compare."], 0, "A changed hash means the entry cannot be found again."),
      q3("dsa-hm-q5", "medium", "What does a rising load factor do?", ["It increases collisions and slows lookups.", "It speeds up lookups.", "It reduces memory use.", "It removes the need to resize."], 0, "A fuller table has more collisions, so the map resizes."),
      q3("dsa-hm-q6", "medium", "What does grouping anagrams with a hash map use as the key?", ["A sorted form or a count signature", "The first letter", "The length", "The original string"], 0, "Anagrams share the same signature."),
      q3("dsa-hm-q7", "hard", "The worst case of a hash lookup is O(n). Why?", ["Every key can land in one bucket.", "Hashing is O(n).", "The table must be scanned twice.", "Keys must be sorted."], 0, "With all keys in one chain, you scan the chain."),
      q3("dsa-hm-q8", "hard", "What is open addressing?", ["Probing other slots when the target is full", "Storing every key in a list", "Hashing twice", "Sorting the buckets"], 0, "The table itself holds all entries."),
      q3("dsa-hm-q9", "hard", "Why is a hash map not ordered?", ["The bucket order comes from the hash", "The keys are strings", "It sorts on read", "It uses a tree"], 0, "Use an ordered structure when order matters."),
      q3("dsa-hm-q10", "hard", "What does a frequency map solve for a subarray sum?", ["It stores prefix sums to count earlier matches", "It sorts the subarray", "It reuses the same count", "It halves the array"], 0, "prefix[j] - prefix[i] = target gives the search key.")
    ]
  },
  {
    id: "dsa-linear",
    title: "Linked lists, stacks and queues",
    level: "Intermediate",
    minutes: 13,
    intro: "A linked list stores nodes with pointers, so insertion at a known node is O(1) but access is O(n). A stack is last in, first out. A queue is first in, first out.",
    points: ["A stack fits nested work: brackets, undo, recursion.", "A queue fits level order: BFS, task scheduling.", "A dummy head node removes the special case at the front."],
    code: "stack = []\nstack.append(x); stack.pop()\n\nfrom collections import deque\nqueue = deque([start])\nqueue.popleft()",
    questions: [
      q3("dsa-lin-q1", "easy", "Which order does a stack use?", ["Last in, first out", "First in, first out", "Sorted order", "Random order"], 0, "The newest item leaves first."),
      q3("dsa-lin-q2", "easy", "Which order does a queue use?", ["First in, first out", "Last in, first out", "Sorted order", "Random order"], 0, "The oldest item leaves first."),
      q3("dsa-lin-q3", "easy", "What is the cost of access by index in a linked list?", ["O(n)", "O(1)", "O(log n)", "O(n\xB2)"], 0, "You must walk the nodes."),
      q3("dsa-lin-q4", "medium", "Why use a dummy head node?", ["It removes the special case for the first node", "It stores the length", "It sorts the list", "It doubles the speed"], 0, "Every insert then has a previous node."),
      q3("dsa-lin-q5", "medium", "Which structure checks balanced brackets?", ["A stack", "A queue", "A heap", "A graph"], 0, "The most recent open bracket must close first."),
      q3("dsa-lin-q6", "medium", "Why not use pop(0) on a Python list as a queue?", ["It shifts every item, so it is O(n)", "It is not allowed", "It removes the wrong item", "It sorts the list"], 0, "Use collections.deque for O(1) at both ends."),
      q3("dsa-lin-q7", "hard", "How do you detect a cycle in a linked list?", ["Two pointers at different speeds", "Sort the nodes", "Count the nodes twice", "Reverse the list"], 0, "The fast pointer meets the slow one inside a cycle."),
      q3("dsa-lin-q8", "hard", "How do you reverse a linked list in place?", ["Walk once and flip each next pointer", "Copy into an array and sort", "Use a stack of values", "Delete and rebuild"], 0, "Keep prev, cur and next, then flip."),
      q3("dsa-lin-q9", "hard", "What does a monotonic stack solve?", ["The next greater element in O(n)", "A full sort", "A shortest path", "A hash lookup"], 0, "Each item enters and leaves once."),
      q3("dsa-lin-q10", "hard", "What is the cost of merging two sorted linked lists?", ["O(n + m)", "O(n * m)", "O(log n)", "O(1)"], 0, "Each node is visited once.")
    ]
  },
  {
    id: "dsa-recursion",
    title: "Recursion and backtracking",
    level: "Intermediate",
    minutes: 14,
    intro: "A recursive function needs a base case and a smaller subproblem. Each call uses a stack frame, so deep recursion can overflow. Backtracking tries a choice, recurses, then undoes the choice.",
    points: ["Recursion is natural for trees; a loop is often safer for long lists.", "Backtracking explores a choice tree and prunes bad branches.", "Memoisation turns repeated subproblems into stored results."],
    code: "def subsets(nums, i=0, cur=None):\n    cur = cur or []\n    if i == len(nums):\n        out.append(cur[:]); return\n    subsets(nums, i + 1, cur)\n    cur.append(nums[i])\n    subsets(nums, i + 1, cur)\n    cur.pop()",
    questions: [
      q3("dsa-rc-q1", "easy", "What must every recursive function have?", ["A base case", "A global variable", "A loop", "A decorator"], 0, "Without a base case the calls never stop."),
      q3("dsa-rc-q2", "easy", "What causes a recursion depth error?", ["Too many nested frames for the stack.", "A missing return type.", "Large integers.", "A slow base case."], 0, "Each pending call keeps a frame until the base case unwinds."),
      q3("dsa-rc-q3", "easy", "What is the base case for factorial of 0?", ["1", "0", "n", "Error"], 0, "The empty product is 1."),
      q3("dsa-rc-q4", "medium", "How many subsets does a set of 3 items have?", ["8", "6", "3", "9"], 0, "Each item is in or out, so 2\xB3 = 8."),
      q3("dsa-rc-q5", "medium", "What does backtracking do after a recursive call?", ["It undoes the choice", "It keeps the choice twice", "It stops the program", "It sorts the result"], 0, "Undoing the choice keeps the state clean for the next branch."),
      q3("dsa-rc-q6", "medium", "What does memoisation store?", ["Results by subproblem key", "The call stack", "The input array", "The recursion limit"], 0, "A stored result is returned instead of recomputed."),
      q3("dsa-rc-q7", "hard", "Why does naive Fibonacci cost O(2\u207F)?", ["It recomputes the same subproblems", "It uses too much memory", "It sorts the input", "It calls itself once"], 0, "The call tree repeats branches."),
      q3("dsa-rc-q8", "hard", "What does the n-queens problem need from backtracking?", ["A check that the new queen is safe", "A full sort", "A hash map of moves", "A binary search"], 0, "Prune a branch as soon as it is invalid."),
      q3("dsa-rc-q9", "hard", "How do you convert deep recursion to a loop?", ["Keep an explicit stack", "Increase the limit only", "Use recursion twice", "Sort the calls"], 0, "The explicit stack replaces the call stack."),
      q3("dsa-rc-q10", "hard", "Why does the order of pruning matter?", ["Early pruning removes many branches at once", "It changes the result", "It uses more memory", "It disables memoisation"], 0, "A strong check at the top of the tree saves the most work.")
    ]
  },
  {
    id: "dsa-trees",
    title: "Trees and binary search trees",
    level: "Intermediate",
    minutes: 14,
    intro: "A tree is a set of nodes with one root and no cycles. In a binary search tree, left < node < right, so search is O(height). Height is O(log n) only when the tree stays balanced.",
    points: ["In-order traversal of a BST gives sorted keys.", "Sorted input builds a chain, so height is O(n).", "A balanced tree keeps search, insert and delete at O(log n)."],
    code: "def inorder(node):\n    if not node:\n        return\n    inorder(node.left)\n    visit(node)\n    inorder(node.right)",
    questions: [
      q3("dsa-tr-q1", "easy", "Which traversal of a BST visits keys in sorted order?", ["In-order", "Pre-order", "Post-order", "Level-order"], 0, "Left, node, right follows the sorted order of a BST."),
      q3("dsa-tr-q2", "easy", "What is the root of a tree?", ["The top node with no parent", "A leaf node", "Any node", "The tallest node"], 0, "Every other node is below the root."),
      q3("dsa-tr-q3", "easy", "What is a leaf?", ["A node with no children", "The root", "A node with one child", "Any node"], 0, "A leaf ends a path."),
      q3("dsa-tr-q4", "medium", "A BST built from sorted input has what height?", ["O(n), because it becomes a chain.", "O(log n), because BSTs balance.", "O(1).", "O(n log n)."], 0, "Sorted input makes every new key a right child."),
      q3("dsa-tr-q5", "medium", "Which traversal copies a tree?", ["Pre-order, root first", "In-order only", "Post-order only", "Level-order only"], 0, "Create the node, then the children."),
      q3("dsa-tr-q6", "medium", "What is the cost of search in a balanced BST?", ["O(log n)", "O(n)", "O(1)", "O(n log n)"], 0, "Each step halves the remaining nodes."),
      q3("dsa-tr-q7", "hard", "What does a heap property add to a binary tree?", ["Every parent compares before its children", "Every node has two children", "It is always balanced", "It stores sorted keys"], 0, "That order makes the top item the extreme value."),
      q3("dsa-tr-q8", "hard", "How do you find the lowest common ancestor in a BST?", ["Walk down while both keys are on one side", "Visit every node", "Sort the keys first", "Use a queue of all nodes"], 0, "The split point is the ancestor."),
      q3("dsa-tr-q9", "hard", "What is a trie good for?", ["Prefix search over strings", "Numeric sorting", "Graph shortest paths", "Memory pooling"], 0, "Each level is one character."),
      q3("dsa-tr-q10", "hard", "What does a self-balancing tree guarantee?", ["Height stays O(log n)", "Every node has two children", "Keys stay unique", "Traversal is constant"], 0, "AVL and red-black trees restore balance after changes.")
    ]
  },
  {
    id: "dsa-sort",
    title: "Sorting and binary search",
    level: "Intermediate",
    minutes: 13,
    intro: "Merge sort is stable and O(n log n) in every case, but it needs extra space. Quicksort sorts in place and averages O(n log n), with an O(n\xB2) worst case. Binary search needs a sorted input.",
    points: ["Stability keeps equal items in their original order.", "Quicksort degrades with bad pivots.", "Binary search uses O(log n) comparisons and O(1) space."],
    code: "lo, hi = 0, len(a) - 1\nwhile lo <= hi:\n    mid = (lo + hi) // 2",
    questions: [
      q3("dsa-sort-q1", "easy", "What does a stable sort keep?", ["The order of equal items", "The original array", "Only unique items", "The largest item"], 0, "Equal keys stay in the order they arrived."),
      q3("dsa-sort-q2", "easy", "What does binary search require?", ["A sorted input", "Unique items", "A hash function", "A linked list"], 0, "The halving step only works when the order is known."),
      q3("dsa-sort-q3", "easy", "Which sort is easiest to write for a small list?", ["Insertion sort", "Merge sort", "Quicksort", "Radix sort"], 0, "It is simple and fast on small inputs."),
      q3("dsa-sort-q4", "medium", "What is the worst case of quicksort?", ["O(n\xB2) with bad pivots", "O(n log n) always", "O(log n)", "O(n)"], 0, "A pivot at one end of sorted input splits off one item at a time."),
      q3("dsa-sort-q5", "medium", "Which sort needs O(n) extra space?", ["Merge sort", "Quicksort", "Heap sort", "Insertion sort"], 0, "Merging needs a second buffer for the merged run."),
      q3("dsa-sort-q6", "medium", "How do you handle a duplicate-heavy array in quicksort?", ["Use three-way partitioning", "Sort it twice", "Pick the first item", "Use a linked list"], 0, "Three-way splits equal items into one group."),
      q3("dsa-sort-q7", "hard", "What does binary search return when the target is absent?", ["The insertion point or -1, by your rule", "0", "The nearest item always", "An error"], 0, "Pick one clear rule and keep it."),
      q3("dsa-sort-q8", "hard", "Why is counting sort O(n + k)?", ["It counts values in a range of size k", "It compares every pair", "It uses recursion", "It stores a tree"], 0, "It never compares two items."),
      q3("dsa-sort-q9", "hard", "What is a good pivot choice for quicksort?", ["A random or median-of-three item", "The first item always", "The largest item", "The last item always"], 0, "A random pivot keeps the bad cases rare."),
      q3("dsa-sort-q10", "hard", "How do you find the k-th largest item in O(n) on average?", ["Quickselect on a partition", "A full sort", "Binary search on values", "A hash map"], 0, "Quickselect recurses into one side only.")
    ]
  },
  {
    id: "dsa-graphs",
    title: "Graphs, BFS and DFS",
    level: "Advanced",
    minutes: 15,
    intro: "A graph is a set of nodes and edges. BFS explores by level and finds the shortest path in an unweighted graph. DFS explores a full branch before it returns. Dijkstra handles non-negative weights.",
    points: ["BFS uses a queue. DFS uses a stack or recursion.", "Mark a node as seen when you enqueue it, not when you visit it.", "Dijkstra fails with negative edges; use Bellman-Ford there."],
    code: "seen = {start}\nq = deque([start])\nwhile q:\n    node = q.popleft()\n    for nxt in adj[node]:\n        if nxt not in seen:\n            seen.add(nxt); q.append(nxt)",
    questions: [
      q3("dsa-gr-q1", "easy", "Which structure does BFS use?", ["A queue", "A stack", "A heap", "A tree"], 0, "First in, first out gives level order."),
      q3("dsa-gr-q2", "easy", "Which structure does DFS use?", ["A stack", "A queue", "A heap", "A set"], 0, "The last node found is explored first."),
      q3("dsa-gr-q3", "easy", "What does BFS find in an unweighted graph?", ["The shortest path in edge count", "The longest path", "A cycle", "The sorted order"], 0, "Each level adds one edge."),
      q3("dsa-gr-q4", "medium", "Why mark a node when you enqueue it?", ["It stops duplicate queue entries", "It sorts the queue", "It finds weights", "It saves memory only"], 0, "A later edge will see it as seen."),
      q3("dsa-gr-q5", "medium", "What does a topological order require?", ["A directed graph with no cycle", "An undirected graph", "Positive weights", "A sorted input"], 0, "Every edge must point forward in the order."),
      q3("dsa-gr-q6", "medium", "What does Dijkstra need from the weights?", ["All weights are non-negative", "All weights are equal", "The graph has no cycles", "The graph is a tree"], 0, "A negative edge can break the greedy choice."),
      q3("dsa-gr-q7", "hard", "What is the cost of BFS on V nodes and E edges?", ["O(V + E)", "O(V * E)", "O(E log E)", "O(V\xB2)"], 0, "Each node and edge is handled once."),
      q3("dsa-gr-q8", "hard", "What does union-find detect quickly?", ["A cycle in an undirected graph", "A shortest path", "A topological order", "A strongly connected part"], 0, "Two nodes already in one set form a cycle."),
      q3("dsa-gr-q9", "hard", "What does a grid act as in a BFS problem?", ["A graph of cells and neighbours", "A tree", "A heap", "A hash map"], 0, "Each cell links to its four neighbours."),
      q3("dsa-gr-q10", "hard", "When does BFS need a 0-1 deque instead of a queue?", ["When edge weights are 0 or 1", "When the graph is a tree", "When weights are negative", "When the graph is dense"], 0, "A zero-weight edge goes to the front.")
    ]
  },
  {
    id: "dsa-dp",
    title: "Dynamic programming and greedy",
    level: "Advanced",
    minutes: 15,
    intro: "Dynamic programming solves overlapping subproblems once and reuses the result. Greedy takes the local best and never revisits it. Greedy is correct only when the local choice is provably safe.",
    points: ["Define the state, the transition and the base case.", "Top-down uses recursion and a cache. Bottom-up fills a table.", "A greedy proof needs an exchange argument."],
    code: "dp = [0] * (n + 1)\nfor i in range(1, n + 1):\n    dp[i] = min(dp[i - 1] + 1, dp[i // 2] + 1 if i % 2 == 0 else dp[i])",
    questions: [
      q3("dsa-dp-q1", "easy", "What does dynamic programming reuse?", ["Results of overlapping subproblems", "The input array", "The call stack", "The output only"], 0, "Store each state once."),
      q3("dsa-dp-q2", "easy", "What does a greedy algorithm do?", ["Takes the best local choice at each step", "Tries every option", "Sorts the input first", "Uses recursion only"], 0, "It never undoes a choice."),
      q3("dsa-dp-q3", "easy", "What is the base case of the Fibonacci table?", ["f(0) = 0 and f(1) = 1", "f(0) = 1", "f(1) = 2", "No base case"], 0, "The first two values seed the table."),
      q3("dsa-dp-q4", "medium", "What are the three parts of a DP solution?", ["State, transition, base case", "Loop, sort, return", "Queue, stack, heap", "Input, output, error"], 0, "Write all three before you code."),
      q3("dsa-dp-q5", "medium", "What does the coin change DP minimise?", ["The number of coins", "The number of calls", "The array size", "The sum"], 0, "Each state stores the fewest coins for that amount."),
      q3("dsa-dp-q6", "medium", "Why is greedy wrong for coin change with coins 1, 3, 4 and target 6?", ["Greedy takes 4+1+1 but 3+3 is shorter", "Greedy takes too long", "The coins are unsorted", "The target is too small"], 0, "The local best is not the global best."),
      q3("dsa-dp-q7", "hard", "What does the knapsack DP state hold?", ["The best value for a capacity and item prefix", "The item count", "The total weight", "The sorted items"], 0, "Each cell combines take and skip."),
      q3("dsa-dp-q8", "hard", "How do you cut O(n\xB2) DP space to O(n)?", ["Keep only the previous row", "Sort the table", "Use a hash map", "Drop the base case"], 0, "A transition that reads one row needs one row."),
      q3("dsa-dp-q9", "hard", "What does the longest common subsequence state compare?", ["Two prefixes of the strings", "Two whole strings", "One character", "The alphabet"], 0, "The table is indexed by both positions."),
      q3("dsa-dp-q10", "hard", "What proves a greedy choice is safe?", ["An exchange argument", "A random test", "A larger input", "A sort"], 0, "Show that any optimal answer can swap in the greedy choice.")
    ]
  }
];

// server/content/tracks/ml.js
var q4 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var ml_default = [
  {
    id: "ml-basics",
    title: "Features, labels and splits",
    level: "Beginner",
    minutes: 12,
    intro: "A supervised model learns a mapping from features to labels. Split the data into train and test parts before you tune anything. If the test set touches training, the score is no longer an estimate of new data.",
    points: ["Fit scalers on the training set only, then apply them to test data.", "A validation split is for tuning. The test split is for the final check.", "Label leakage makes a model look perfect and fail in production."],
    code: "X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=0)",
    questions: [
      q4("ml-b-q1", "easy", "What is a label?", ["The value the model should predict.", "A column used as input.", "A row identifier.", "A model parameter."], 0, "Features are the input. The label is the target."),
      q4("ml-b-q2", "easy", "Why split data before training?", ["To measure the model on data it has not seen.", "To make training faster.", "To remove missing values.", "To store less data."], 0, "Only unseen data shows whether the model generalises."),
      q4("ml-b-q3", "easy", "What is supervised learning?", ["Learning from labelled examples", "Finding groups without labels", "Tuning a database", "Writing rules by hand"], 0, "The label tells the model the right answer."),
      q4("ml-b-q4", "medium", "You fit a scaler on all data, then split. What is the problem?", ["Information from the test set leaks into training.", "The scaler will not work.", "The split becomes random again.", "The labels change scale."], 0, "The test statistics must stay unseen until evaluation."),
      q4("ml-b-q5", "medium", "What is a validation set for?", ["Tuning choices such as model and settings", "The final report", "Storing the labels", "Cleaning the data"], 0, "Keep the test set for the last check."),
      q4("ml-b-q6", "medium", "What does a class imbalance mean?", ["One class has far more rows", "Every class is equal", "The labels are missing", "The model is deep"], 0, "Accuracy can look high when the model only predicts the big class."),
      q4("ml-b-q7", "hard", "A feature is filled from the target column. What is this called?", ["Label leakage", "Regularisation", "Underfitting", "Class imbalance"], 0, "The model gets the answer through an input."),
      q4("ml-b-q8", "hard", "Why does random splitting fail on time series?", ["Future rows can land in training", "The order does not matter", "The labels are text", "The model is slow"], 0, "Split by time so training always comes first."),
      q4("ml-b-q9", "hard", "What does cross-validation do?", ["Trains on several folds and averages the score", "Trains once on all data", "Removes the test set", "Sorts the rows"], 0, "Each fold is a validation check once."),
      q4("ml-b-q10", "hard", "Why keep a baseline model?", ["It shows what a simple rule already achieves", "It is required by the library", "It replaces the test set", "It makes training faster"], 0, "Beat the baseline before you trust a complex model.")
    ]
  },
  {
    id: "ml-data",
    title: "Data with NumPy and pandas",
    level: "Beginner",
    minutes: 12,
    intro: "NumPy arrays are fixed-type blocks with fast vector operations. pandas adds labels, joins and grouped summaries. A vectorised expression is usually much faster than a Python loop.",
    points: ["A NumPy array has one dtype, which makes the maths fast.", "`df.groupby(...).mean()` summarises by key.", "Always check the shape before you train."],
    code: 'import numpy as np, pandas as pd\nx = np.array([1, 2, 3])\nx * 2                      # [2, 4, 6]\ndf.groupby("city")["fare"].mean()',
    questions: [
      q4("ml-d-q1", "easy", "What is the shape of a table with 100 rows and 5 columns?", ["(100, 5)", "(5, 100)", "(500,)", "(100,)"], 0, "Shape is rows then columns."),
      q4("ml-d-q2", "easy", "Why are NumPy operations fast?", ["They run in compiled code over a whole array", "They use a Python loop", "They cache every result", "They avoid memory"], 0, "Vectorised loops avoid per-item Python overhead."),
      q4("ml-d-q3", "easy", "What does df.isna().sum() count?", ["Missing values per column", "Rows per column", "Duplicates", "The size in bytes"], 0, "isna marks missing cells, and sum counts them."),
      q4("ml-d-q4", "medium", 'What does df.groupby("city").size() return?', ["A count of rows per city", "The first row per city", "The mean of all columns", "A sorted copy"], 0, "size() counts the rows in each group."),
      q4("ml-d-q5", "medium", "What is a pandas Series?", ["One labelled column", "A whole table", "A model", "A file"], 0, "A DataFrame is a set of aligned Series."),
      q4("ml-d-q6", "medium", 'What does `df["x"].fillna(df["x"].median())` do?', ["Replaces missing values with the median", "Drops the column", "Sorts the column", "Converts to text"], 0, "The median is a common safe fill value."),
      q4("ml-d-q7", "hard", 'Why is chained assignment df[df.a > 1]["b"] = 0 unreliable?', ["It may change a copy, not the frame", "It is a syntax error", "It sorts the frame", "It needs a loop"], 0, "Use .loc for a clear target."),
      q4("ml-d-q8", "hard", "What does a merge on a key do?", ["Matches rows from two tables by the key", "Appends rows", "Sorts both tables", "Deletes the key"], 0, "The key links the rows."),
      q4("ml-d-q9", "hard", "What does broadcasting do in NumPy?", ["Stretches a smaller array over a larger one", "Copies the whole array", "Sorts the array", "Casts to text"], 0, "The shapes align from the right when compatible."),
      q4("ml-d-q10", "hard", "Why cast a category column to a category dtype?", ["It saves memory and speeds grouping", "It sorts automatically", "It removes missing values", "It trains the model"], 0, "The values are stored as small integer codes.")
    ]
  },
  {
    id: "ml-regression",
    title: "Linear and logistic regression",
    level: "Beginner",
    minutes: 13,
    intro: "Linear regression fits a line that minimises squared error. Logistic regression maps a score through the sigmoid to a probability. Both are strong baselines and both are easy to explain.",
    points: ["A coefficient shows the change in the output per unit of a feature.", "Logistic regression outputs a probability, not a class.", "Scale features before a regularised model."],
    code: "model = LogisticRegression(max_iter=1000)\nmodel.fit(X_train, y_train)\np = model.predict_proba(X_test)[:, 1]",
    questions: [
      q4("ml-r-q1", "easy", "What does linear regression minimise?", ["Squared error", "The number of rows", "The learning rate", "The feature count"], 0, "The best line has the smallest sum of squared residuals."),
      q4("ml-r-q2", "easy", "What does logistic regression output?", ["A probability between 0 and 1", "A class label only", "A count", "A distance"], 0, "The sigmoid maps a score to a probability."),
      q4("ml-r-q3", "easy", "What is a residual?", ["The difference between actual and predicted", "A missing value", "A feature", "A coefficient"], 0, "The model tries to shrink the residuals."),
      q4("ml-r-q4", "medium", "What does a coefficient of 2 mean in linear regression?", ["The output grows by 2 per unit of that feature, others fixed", "The feature is twice as important", "The model is twice as accurate", "The feature has two values"], 0, "The coefficient is a slope, not an importance score."),
      q4("ml-r-q5", "medium", "What does L2 regularisation do?", ["Pushes weights toward zero", "Removes rows", "Raises the learning rate", "Adds features"], 0, "The penalty keeps the model simpler."),
      q4("ml-r-q6", "medium", "Why scale features before regularisation?", ["The penalty must treat features fairly", "The model cannot read big numbers", "It speeds up the plot", "It changes the labels"], 0, "Large scales get a smaller effective penalty otherwise."),
      q4("ml-r-q7", "hard", "What does multicollinearity do to the coefficients?", ["It makes them unstable", "It makes them zero", "It removes the intercept", "It doubles the R\xB2"], 0, "Correlated features share the same signal."),
      q4("ml-r-q8", "hard", "What does the sigmoid do to a score of 0?", ["It gives 0.5", "It gives 0", "It gives 1", "It gives -1"], 0, "The midpoint maps to a half probability."),
      q4("ml-r-q9", "hard", "What does R\xB2 measure?", ["The share of variance explained", "The number of features", "The training time", "The residual size in units"], 0, "One means a perfect fit on that data."),
      q4("ml-r-q10", "hard", "Why is a linear model a good first baseline?", ["It is fast, stable and easy to explain", "It always beats trees", "It needs no data", "It cannot overfit"], 0, "A simple model sets a clear bar.")
    ]
  },
  {
    id: "ml-trees",
    title: "Decision trees and ensembles",
    level: "Intermediate",
    minutes: 13,
    intro: "A decision tree splits the data on feature thresholds to reduce impurity. A single tree overfits easily. Bagging averages many trees, and boosting fits each new tree to the errors of the last.",
    points: ["Random forest averages deep trees to lower variance.", "Gradient boosting adds shallow trees and needs careful tuning.", "A feature importance score is not a causal effect."],
    code: "rf = RandomForestClassifier(n_estimators=300)\nrf.fit(X_train, y_train)\nrf.feature_importances_",
    questions: [
      q4("ml-t-q1", "easy", "What does a decision tree use to split data?", ["A feature threshold", "A random hash", "A distance matrix", "A learning rate"], 0, "Each node tests one simple condition."),
      q4("ml-t-q2", "easy", "What does a random forest combine?", ["Many decision trees", "Many linear models", "Many clusters", "Many datasets"], 0, "The trees vote or average."),
      q4("ml-t-q3", "easy", "What does a leaf in a decision tree hold?", ["The prediction", "A feature name", "The training data", "A threshold"], 0, "The path ends at a prediction."),
      q4("ml-t-q4", "medium", "Why does bagging reduce variance?", ["It averages models trained on different samples", "It removes features", "It increases the depth", "It adds noise"], 0, "Independent errors cancel in the average."),
      q4("ml-t-q5", "medium", "How does boosting build trees?", ["Each tree fits the remaining errors", "Each tree is independent", "Each tree uses fewer rows", "Each tree is deeper"], 0, "The sum of small trees becomes the model."),
      q4("ml-t-q6", "medium", "What does max_depth control?", ["How deep a tree may grow", "The learning rate", "The row count", "The number of classes"], 0, "A shallower tree is less likely to overfit."),
      q4("ml-t-q7", "hard", "What is out-of-bag error?", ["Error on the rows a tree did not sample", "Error on the test set", "Error on the training set", "The error after pruning"], 0, "The unused rows act as a free validation set."),
      q4("ml-t-q8", "hard", "Why do trees need less feature scaling?", ["Splits use order, not distance", "They normalise internally", "They drop big values", "They use a sigmoid"], 0, "A threshold is unchanged by a monotonic scale."),
      q4("ml-t-q9", "hard", "What does a partial dependence plot show?", ["The average prediction as one feature changes", "The training time", "The class balance", "The residual spread"], 0, "It holds other features at their observed values."),
      q4("ml-t-q10", "hard", "Why can feature importance mislead?", ["Correlated features share importance", "It ignores the model", "It uses the test set", "It is always negative"], 0, "A redundant feature can look unimportant.")
    ]
  },
  {
    id: "ml-overfit",
    title: "Overfitting and validation",
    level: "Intermediate",
    minutes: 13,
    intro: "Overfitting is a model that memorises the training set. The sign is a low training error and a high validation error. More data, simpler models and regularisation all reduce the gap.",
    points: ["Compare train and validation error, not test error, while tuning.", "Regularisation trades a little training accuracy for better generalisation.", "Early stopping ends training when validation error starts to rise."],
    code: "for epoch in range(100):\n    train()\n    if val_loss > best_val_loss:\n        break",
    questions: [
      q4("ml-o-q1", "easy", "What is the classic sign of overfitting?", ["Low training error, high validation error", "High error on both sets", "Low error on both sets", "Slow training"], 0, "The model fits noise that does not repeat in new data."),
      q4("ml-o-q2", "easy", "What does regularisation do?", ["It penalises complexity to improve generalisation.", "It removes the validation set.", "It increases the learning rate.", "It balances the classes."], 0, "The penalty keeps weights smaller."),
      q4("ml-o-q3", "easy", "What is underfitting?", ["High error on training and validation", "Low error on both", "A very large dataset", "A missing feature"], 0, "The model is too simple for the signal."),
      q4("ml-o-q4", "medium", "Which change is most likely to reduce overfitting?", ["Add more training data", "Add more features", "Train longer", "Remove the validation set"], 0, "More data makes memorising individual points less useful."),
      q4("ml-o-q5", "medium", "What is early stopping?", ["End training when validation error stops improving.", "Stop when the training loss is zero.", "Stop after one epoch.", "Stop when the GPU is idle."], 0, "It saves the best model before overfitting starts."),
      q4("ml-o-q6", "medium", "Why not tune on the test set?", ["The score stops estimating new data", "The test set is smaller", "It takes too long", "The labels change"], 0, "Tuning leaks test information into the model."),
      q4("ml-o-q7", "hard", "What does dropout do?", ["It hides random units during training", "It removes rows", "It lowers the learning rate", "It adds layers"], 0, "The network cannot depend on one unit."),
      q4("ml-o-q8", "hard", "What does a learning curve with a wide train and validation gap show?", ["Overfitting", "Perfect fit", "A data leak", "A slow optimiser"], 0, "The model does much better on seen data."),
      q4("ml-o-q9", "hard", "Why does weight decay help?", ["It keeps the weights small and smooth", "It removes features", "It doubles the data", "It changes the labels"], 0, "Smooth functions generalise better."),
      q4("ml-o-q10", "hard", "What is data augmentation?", ["Creating varied training examples from real ones", "Deleting weak rows", "Sorting the data", "Copying the test set"], 0, "The model sees more variety without new collection.")
    ]
  },
  {
    id: "ml-metrics",
    title: "Metrics and confusion matrices",
    level: "Intermediate",
    minutes: 12,
    intro: "A confusion matrix counts true positives, false positives, true negatives and false negatives. Precision is TP / (TP + FP). Recall is TP / (TP + FN). Accuracy alone hides errors when classes are imbalanced.",
    points: ["Use recall when a missed positive is costly.", "Use precision when a false alarm is costly.", "F1 is the harmonic mean of precision and recall."],
    code: "precision = tp / (tp + fp)\nrecall = tp / (tp + fn)\nf1 = 2 * precision * recall / (precision + recall)",
    questions: [
      q4("ml-m-q1", "easy", "What does precision measure?", ["How many predicted positives are real", "How many real positives were found", "Overall accuracy", "Training speed"], 0, "Precision is TP / (TP + FP)."),
      q4("ml-m-q2", "easy", "What does recall measure?", ["How many real positives were found", "How many predicted positives are real", "The total accuracy", "The error rate"], 0, "Recall is TP / (TP + FN)."),
      q4("ml-m-q3", "easy", "What is a false negative?", ["A real positive predicted as negative", "A real negative predicted as positive", "A correct negative", "A missing label"], 0, "The model missed a true case."),
      q4("ml-m-q4", "medium", "A spam filter must not lose real email. Which metric matters most?", ["Recall for the real-email class", "Precision for spam", "Raw accuracy", "Training loss"], 0, "Missing real email is a false negative, which recall tracks."),
      q4("ml-m-q5", "medium", "Why can accuracy mislead on a 99:1 dataset?", ["Predicting the majority class alone scores 99%.", "Accuracy is always lower than F1.", "The minority class is not counted.", "Accuracy needs a confusion matrix."], 0, "A useless majority-class model still looks accurate."),
      q4("ml-m-q6", "medium", "What is F1?", ["The harmonic mean of precision and recall", "The average of two accuracies", "The sum of the two errors", "The maximum of precision and recall"], 0, "It balances the two rates."),
      q4("ml-m-q7", "hard", "What does an F1 score of 0 mean?", ["Precision or recall is zero.", "The model is perfect.", "The dataset is empty.", "The classes are balanced."], 0, "F1 is the harmonic mean, so a zero input drives it to zero."),
      q4("ml-m-q8", "hard", "What does a ROC curve plot?", ["True positive rate against false positive rate", "Precision against recall", "Loss against epoch", "Time against size"], 0, "Each threshold gives one point."),
      q4("ml-m-q9", "hard", "When is a PR curve better than ROC?", ["When the positive class is rare", "When the classes are balanced", "When the model is linear", "When the data is small"], 0, "ROC looks optimistic on very imbalanced data."),
      q4("ml-m-q10", "hard", "What does a regression MAE of 3 mean?", ["The average absolute error is 3 units", "The error is 3 percent", "The model is 3 times slower", "The R\xB2 is 3"], 0, "MAE keeps the units of the target.")
    ]
  },
  {
    id: "ml-features",
    title: "Feature engineering and preprocessing",
    level: "Advanced",
    minutes: 13,
    intro: "Good features often matter more than a bigger model. Encode categories, scale numbers, and handle missing values with a fixed rule. Put all of it in a pipeline so training and production agree.",
    points: ["One-hot encoding makes one column per category.", "Fit the encoder on training data only.", "A pipeline stops the train and serve steps from drifting apart."],
    code: 'pre = ColumnTransformer([\n  ("num", StandardScaler(), num_cols),\n  ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),\n])\npipe = Pipeline([("pre", pre), ("clf", LogisticRegression())])',
    questions: [
      q4("ml-f-q1", "easy", "What does one-hot encoding do?", ["Makes one column per category", "Maps categories to 1, 2, 3", "Removes the column", "Sorts the column"], 0, "The model then sees no false order."),
      q4("ml-f-q2", "easy", "Which column type needs scaling?", ["Numeric", "Text", "Date", "Boolean"], 0, "Distance and gradient models care about scale."),
      q4("ml-f-q3", "easy", "What is a missing value strategy?", ["Fill with a fixed rule or drop the row", "Set it to a random number", "Ignore it", "Duplicate the row"], 0, "Pick a rule and apply it the same way everywhere."),
      q4("ml-f-q4", "medium", "Why is one-hot better than 1, 2, 3 for colour labels?", ["Numbers create a false order", "It saves memory", "It is faster", "It removes categories"], 0, "A model can read 3 > 1 as a real relation."),
      q4("ml-f-q5", "medium", "What is a train and serve pipeline for?", ["Applying the same transforms in both places", "Training faster", "Storing the model", "Cleaning logs"], 0, "One object holds the fit and the transform."),
      q4("ml-f-q6", "medium", "What does target encoding replace a category with?", ["Its mean target value", "Its row number", "Its text length", "A random value"], 0, "Use out-of-fold values to avoid leakage."),
      q4("ml-f-q7", "hard", "Why is a count feature useful for high-cardinality categories?", ["It gives a smooth numeric signal", "It removes the category", "It makes one-hot smaller", "It sorts the rows"], 0, "Rare and common categories become comparable."),
      q4("ml-f-q8", "hard", "What does a log transform help with?", ["A long right tail in the values", "Missing values", "Text columns", "Class labels"], 0, "It pulls large values closer together."),
      q4("ml-f-q9", "hard", "What is feature leakage through a time window?", ["A feature that uses future data", "A feature with a typo", "A scaled column", "A dropped column"], 0, "Production data will not have that future value."),
      q4("ml-f-q10", "hard", "Why check the distribution of a feature in production?", ["Train and serve data can drift apart", "The model is random", "The labels change daily", "The data is always clean"], 0, "Drift breaks the learned relation.")
    ]
  },
  {
    id: "ml-nn",
    title: "Neural networks and training",
    level: "Advanced",
    minutes: 14,
    intro: "A neural network stacks layers of weighted sums and non-linear activations. Backpropagation computes the gradient of the loss. The optimiser uses that gradient to update the weights.",
    points: ["Without a non-linear activation, stacked layers collapse into one linear map.", "The learning rate controls the size of each step.", "A loss curve that goes up usually means the rate is too high."],
    code: "model = nn.Sequential(\n  nn.Linear(8, 32), nn.ReLU(),\n  nn.Linear(32, 1), nn.Sigmoid(),\n)",
    questions: [
      q4("ml-n-q1", "easy", "What does a neuron compute?", ["A weighted sum and an activation", "A hash", "A cluster", "A sort"], 0, "The weights and a bias feed the activation."),
      q4("ml-n-q2", "easy", "What does backpropagation compute?", ["The gradient of the loss for each weight", "The next input", "The test score", "The class balance"], 0, "The chain rule moves the error backward."),
      q4("ml-n-q3", "easy", "What does an epoch mean?", ["One pass over the training data", "One layer", "One weight", "One class"], 0, "Each epoch sees the whole training set."),
      q4("ml-n-q4", "medium", "What does a non-linear activation add?", ["The ability to fit curved relations", "Faster arithmetic", "Less memory", "A larger learning rate"], 0, "Stacked linear layers are still linear."),
      q4("ml-n-q5", "medium", "What does a high learning rate cause?", ["The loss bounces or diverges", "The model trains slower", "The model underfits", "The data leaks"], 0, "The step jumps over the good region."),
      q4("ml-n-q6", "medium", "Why split data into batches?", ["To fit the step in memory and add noise", "To remove rows", "To sort the data", "To freeze weights"], 0, "Small batches keep the gradient noisy but cheap."),
      q4("ml-n-q7", "hard", "What does the sigmoid suit at the output?", ["A binary probability", "A count", "A coordinate", "A category"], 0, "The output stays between 0 and 1."),
      q4("ml-n-q8", "hard", "What does batch normalisation do?", ["Normalises activations inside the network", "Normalises the labels", "Removes layers", "Raises the loss"], 0, "It makes training more stable."),
      q4("ml-n-q9", "hard", "Why does the loss not reach zero on real data?", ["Noise and limits of the features", "The optimiser is broken", "The data is too small", "The learning rate is zero"], 0, "Some error is irreducible."),
      q4("ml-n-q10", "hard", "What does transfer learning reuse?", ["A model trained on a large related dataset", "The test labels", "The learning rate only", "The data split"], 0, "The learned features transfer to the new task.")
    ]
  },
  {
    id: "ml-unsup",
    title: "Clustering and dimensionality reduction",
    level: "Advanced",
    minutes: 13,
    intro: "Unsupervised learning finds structure without labels. k-means groups points by distance to a centre. PCA projects data onto the directions with the most variance.",
    points: ["Scale features before k-means, because it uses distance.", "The elbow method and silhouette score help pick k.", "PCA keeps a chosen share of the variance."],
    code: "km = KMeans(n_clusters=4, n_init=10).fit(Xs)\npca = PCA(n_components=2).fit_transform(Xs)",
    questions: [
      q4("ml-u-q1", "easy", "What does k-means need from you?", ["The number of clusters", "The labels", "A learning rate", "A threshold"], 0, "The k value is set before training."),
      q4("ml-u-q2", "easy", "What does a cluster centre represent?", ["The mean of its points", "The first point", "The largest point", "A label"], 0, "k-means updates each centre to the mean."),
      q4("ml-u-q3", "easy", "What does PCA reduce?", ["The number of dimensions", "The number of rows", "The labels", "The classes"], 0, "It keeps the main directions of variance."),
      q4("ml-u-q4", "medium", "Why scale before k-means?", ["Distance is sensitive to units", "It sorts the data", "It sets k", "It removes outliers"], 0, "A large-range feature would dominate."),
      q4("ml-u-q5", "medium", "What does the elbow method look at?", ["The within-cluster error as k grows", "The accuracy", "The row count", "The learning rate"], 0, "The curve bends where more clusters stop helping."),
      q4("ml-u-q6", "medium", "What is the silhouette score?", ["How close a point is to its own cluster versus others", "The cluster size", "The number of features", "The training time"], 0, "A higher score means clearer groups."),
      q4("ml-u-q7", "hard", "What is a limit of k-means?", ["It assumes round, similar-size clusters", "It needs labels", "It cannot scale", "It always overfits"], 0, "Elongated clusters are split badly."),
      q4("ml-u-q8", "hard", "How many components does PCA keep?", ["As many as you choose, or enough for a variance target", "Always two", "All of them", "One per row"], 0, "A variance threshold sets the count."),
      q4("ml-u-q9", "hard", "What does DBSCAN find that k-means cannot?", ["Clusters of arbitrary shape and noise points", "The exact k", "A probability", "A sorted order"], 0, "It groups by density."),
      q4("ml-u-q10", "hard", "Why is a 3D PCA plot useful for exploration?", ["It shows structure in two or three axes", "It proves the model works", "It labels the clusters", "It removes outliers"], 0, "The view is a summary, not proof.")
    ]
  },
  {
    id: "ml-kt",
    title: "Knowledge tracing with BKT",
    level: "Advanced",
    minutes: 14,
    intro: "Bayesian Knowledge Tracing keeps a probability that the learner knows a skill. After each answer, the estimate is updated with the slip rate (wrong when you know it) and the guess rate (right when you do not). The learn rate models learning between attempts.",
    points: ["A correct answer raises the mastery estimate, but never to 100%.", "A high guess rate makes correct answers less informative.", "This tutor stores one BKT value per user and lesson."],
    code: "pL = 0.35\n# correct answer\npost = pL * (1 - slip) / (pL * (1 - slip) + (1 - pL) * guess)\npL = post + (1 - post) * learn",
    questions: [
      q4("ml-k-q1", "easy", "In BKT, what does the slip parameter model?", ["Answering wrong when you know the skill", "Answering right by guessing", "Forgetting over time", "A skipped question"], 0, "Slip is the error rate of a learner who knows the skill."),
      q4("ml-k-q2", "easy", "What happens to mastery after a correct answer?", ["It rises, but stays below 1.", "It becomes 1.", "It stays the same.", "It falls."], 0, "Slip and guess keep the estimate uncertain."),
      q4("ml-k-q3", "easy", "What is a skill in a knowledge tracing model?", ["The unit the model tracks mastery for", "A question", "An answer", "A user"], 0, "Here each lesson is a skill."),
      q4("ml-k-q4", "medium", "What does the learn rate control?", ["The gain in mastery between observations", "The size of the dataset", "The question timer", "The number of skills"], 0, "pLearn moves the estimate up after each observation."),
      q4("ml-k-q5", "medium", "What does a high guess rate do?", ["Makes a correct answer less informative", "Makes mastery fall", "Removes the slip term", "Doubles the learn rate"], 0, "A right answer may come from guessing."),
      q4("ml-k-q6", "medium", "Why store one BKT estimate per lesson?", ["So a weak topic does not hide behind a strong one", "To save memory", "To sort the courses", "To set the timer"], 0, "Per-skill estimates show real gaps."),
      q4("ml-k-q7", "hard", "Why does this tutor also ask for confidence?", ["Correct-but-unsure and wrong-but-sure need different lessons.", "It replaces the answer score.", "It sets the question timer.", "It picks the next course."], 0, "Confidence separates the Impostor and Blind Spot classes."),
      q4("ml-k-q8", "hard", "What does a low accuracy with high confidence suggest?", ["A misconception", "A lazy learner", "A data error only", "A perfect model"], 0, "The learner believes a wrong model."),
      q4("ml-k-q9", "hard", "What does a high accuracy with low confidence suggest?", ["Knowledge without trust in it", "A misconception", "A missing skill", "A data leak"], 0, "The learner knows more than they believe."),
      q4("ml-k-q10", "hard", "What is the order of a BKT update after one answer?", ["Posterior from the answer, then the learn step", "Learn step, then posterior", "Only the learn step", "Only the posterior"], 0, "The observed answer updates the belief first.")
    ]
  }
];

// server/content/tracks/web.js
var q5 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var web_default = [
  {
    id: "web-html",
    title: "HTML and document structure",
    level: "Beginner",
    minutes: 10,
    intro: "HTML gives a page its structure and meaning. A landmark element such as `header`, `nav` or `main` helps both people and screen readers. A button is for an action, and a link is for navigation.",
    points: ["Use one `h1` per page and keep the heading order.", "`alt` text describes an image for people who cannot see it.", "A `label` connected to an input makes the field easier to use."],
    code: '<main>\n  <h1>My courses</h1>\n  <img src="chart.png" alt="Scores by week" />\n  <label for="search">Search</label>\n  <input id="search" type="search" />\n</main>',
    questions: [
      q5("web-ht-q1", "easy", "Which element holds the main content?", ["main", "div", "span", "aside"], 0, "main marks the central content of the page."),
      q5("web-ht-q2", "easy", "What is alt text for?", ["Describing an image for people who cannot see it", "Styling the image", "Making the image smaller", "Linking the image"], 0, "A screen reader reads the alt text."),
      q5("web-ht-q3", "easy", "Which element creates a link?", ["a", "link", "href", "nav"], 0, "The anchor element with href makes a link."),
      q5("web-ht-q4", "medium", "Which element should start an action?", ["button", "a", "div", "span"], 0, "A button is reachable and works with the keyboard."),
      q5("web-ht-q5", "medium", 'What does a label with for="email" do?', ["Connects the text to the input with that id", "Styles the input", "Sends the form", "Sets the value"], 0, "The connection also enlarges the click target."),
      q5("web-ht-q6", "medium", "Why use semantic elements instead of divs?", ["They carry meaning for tools and people", "They load faster", "They need no CSS", "They are required"], 0, "Meaning helps screen readers and search tools."),
      q5("web-ht-q7", "hard", "What does the defer attribute do on a script?", ["Runs it after the HTML is parsed", "Runs it before the HTML", "Blocks the parser", "Loads it twice"], 0, "The order of the scripts stays the same."),
      q5("web-ht-q8", "hard", "Why is a table wrong for page layout?", ["It describes data, not layout", "It is slow", "It cannot hold text", "It needs JavaScript"], 0, "Use layout tools and keep tables for data."),
      q5("web-ht-q9", "hard", "What does the viewport meta tag do?", ["Sets the page width for mobile screens", "Sets the title", "Loads fonts", "Sets the language"], 0, "Without it phones show a zoomed-out page."),
      q5("web-ht-q10", "hard", "Why is a placeholder not a label?", ["It disappears on typing and is not reliable for help", "It cannot hold text", "It is not visible", "It breaks the form"], 0, "Keep a real label and use the placeholder as a hint.")
    ]
  },
  {
    id: "web-css",
    title: "CSS, the box model and layout",
    level: "Beginner",
    minutes: 13,
    intro: "`box-sizing: border-box` makes width include padding and border. Flexbox lays items along one axis. Grid defines rows and columns. `1fr` shares the free space after fixed tracks.",
    points: ["flex: 1 means grow and shrink from a zero basis.", "min-width: 0 lets a flex child shrink below its content size.", "Grid gap does not add to the track size."],
    code: ".row { display: flex; gap: 12px; }\n.row > .grow { flex: 1; min-width: 0; }\n.grid { display: grid; grid-template-columns: 2fr 1fr; gap: 16px; }",
    questions: [
      q5("web-css-q1", "easy", "What does box-sizing: border-box include in the width?", ["Padding and border", "Margin only", "Nothing extra", "The scrollbar"], 0, "The declared width covers content, padding and border."),
      q5("web-css-q2", "easy", "What does grid-template-columns: 2fr 1fr do?", ["Gives the first column twice the free space", "Makes two equal columns", "Fixes both columns at 2px and 1px", "Stacks the columns"], 0, "fr shares the free space by ratio."),
      q5("web-css-q3", "easy", "Which display value lays items in a row or column?", ["flex", "block", "inline", "none"], 0, "Flexbox works on one axis."),
      q5("web-css-q4", "medium", "Why does a flex child overflow instead of shrinking?", ["It keeps its content min-width. Use min-width: 0.", "Flex children cannot shrink.", "The gap is too large.", "Border-box is off."], 0, "The automatic minimum size stops the shrink."),
      q5("web-css-q5", "medium", "What does position: sticky do?", ["It stays in flow until a scroll threshold", "It leaves the layout", "It fixes it to the viewport always", "It hides the element"], 0, "A top or bottom value sets the point."),
      q5("web-css-q6", "medium", "Which selector has the highest specificity?", ["#id", ".class", "element", "*"], 0, "An id beats a class, which beats an element."),
      q5("web-css-q7", "hard", "What does a media query do?", ["Applies rules for a screen condition", "Loads an image", "Changes the HTML", "Sets a cookie"], 0, "It is the base of a responsive layout."),
      q5("web-css-q8", "hard", "Why does z-index fail on a static element?", ["It only applies to positioned or flex items", "The value is wrong", "It needs a browser prefix", "It needs a class"], 0, "Stacking needs a positioning context."),
      q5("web-css-q9", "hard", "What does contain: layout do?", ["Limits layout work to the subtree", "Hides the content", "Fixes the height", "Adds a border"], 0, "It can make a busy page faster."),
      q5("web-css-q10", "hard", "Why prefer rem for font sizes?", ["It follows the user root size", "It is smaller", "It is faster", "It needs no units"], 0, "px ignores the user setting.")
    ]
  },
  {
    id: "web-dom",
    title: "The DOM and events",
    level: "Beginner",
    minutes: 11,
    intro: "The browser turns HTML into a tree of nodes. Events travel down to the target and bubble back up. One listener on a parent can handle clicks from many children: that is event delegation.",
    points: ["preventDefault stops the browser default. stopPropagation stops the bubble.", "querySelectorAll returns a static NodeList.", "Delegation keeps listener count low and works for new children."],
    code: "list.addEventListener('click', (e) => {\n  const row = e.target.closest('[data-id]')\n  if (row) open(row.dataset.id)\n})",
    questions: [
      q5("web-dom-q1", "easy", "What does preventDefault do?", ["It stops the browser default action.", "It stops the event bubble.", "It removes the element.", "It reloads the page."], 0, "The event still propagates; only the default behaviour is cancelled."),
      q5("web-dom-q2", "easy", "What is event delegation?", ["One parent listener handles child events.", "One listener per child.", "A listener on window only.", "A CSS rule for events."], 0, "Events bubble up, so the parent can handle them."),
      q5("web-dom-q3", "easy", "What does textContent do on read?", ["Returns the text of the node", "Returns the HTML", "Returns the style", "Returns the parent"], 0, "It does not include tags."),
      q5("web-dom-q4", "medium", "Which is true about querySelectorAll?", ["It returns a static NodeList.", "It returns a live HTMLCollection.", "It returns one element.", "It returns a string."], 0, "The list does not update when the DOM changes. Use getElementsByClassName for live lists."),
      q5("web-dom-q5", "medium", 'What does element.closest("li") find?', ["The nearest li ancestor, or the element itself", "A child li", "The next li", "All li nodes"], 0, "closest walks up the tree."),
      q5("web-dom-q6", "medium", "What does a form submit event need to do in a single page app?", ["Call preventDefault and handle the data", "Reload the page", "Clear the HTML", "Set a cookie"], 0, "The default submit would navigate away."),
      q5("web-dom-q7", "hard", "Why does innerHTML with user input create a risk?", ["It can run injected markup and script", "It is slower", "It removes classes", "It needs a prefix"], 0, "Use textContent for untrusted text."),
      q5("web-dom-q8", "hard", "What is the difference between target and currentTarget?", ["target is the origin, currentTarget owns the listener", "They are the same", "currentTarget is the parent", "target is the listener"], 0, "Delegation depends on this difference."),
      q5("web-dom-q9", "hard", "Why batch DOM reads before writes?", ["Each mixed pass can force layout", "Writes are async", "Reads change the DOM", "The DOM is immutable"], 0, "Layout work repeats when read and write alternate."),
      q5("web-dom-q10", "hard", "What does a passive event listener allow?", ["The browser to scroll without waiting for the handler", "The handler to run twice", "The event to skip the bubble", "The listener to be async"], 0, "It helps scroll performance.")
    ]
  },
  {
    id: "web-forms",
    title: "Forms and validation",
    level: "Intermediate",
    minutes: 11,
    intro: "A form collects input and sends it to the server. Native input types give free checks and the right keyboard on a phone. Always validate again on the server, because the browser can be bypassed.",
    points: ['`required`, `minlength` and `type="email"` are native checks.', "`autocomplete` helps people fill the form fast.", "A label with `for` improves touch and screen reader use."],
    code: '<form>\n  <label for="mail">Email</label>\n  <input id="mail" name="email" type="email" required autocomplete="email" />\n  <button type="submit">Save</button>\n</form>',
    questions: [
      q5("web-fm-q1", "easy", "Which input type gives an email keyboard on a phone?", ['type="email"', 'type="text"', 'type="search"', 'type="url"'], 0, "The type sets the keyboard and a basic check."),
      q5("web-fm-q2", "easy", "What does required do?", ["Stops an empty submit", "Clears the field", "Sets a default", "Hides the field"], 0, "The browser blocks the submit until the field has a value."),
      q5("web-fm-q3", "easy", "Why validate on the server too?", ["The browser check can be bypassed", "The server is faster", "The browser cannot check", "It saves memory"], 0, "Never trust data from the client."),
      q5("web-fm-q4", "medium", "What does the name attribute do?", ["Sets the key sent with the form data", "Sets the label", "Sets the style", "Sets the id"], 0, "The key and value travel to the server."),
      q5("web-fm-q5", "medium", "Why show an error next to the field?", ["The person can fix it in place", "It is shorter", "It needs no style", "It hides the error"], 0, "A clear message next to the input is easy to act on."),
      q5("web-fm-q6", "medium", 'What does autocomplete="one-time-code" help with?', ["Filling a verification code from a message", "Sending the form", "Sorting fields", "Hiding the field"], 0, "The phone or browser can offer the code."),
      q5("web-fm-q7", "hard", "Why is a disabled submit button a poor error signal?", ["It gives no reason and blocks the keyboard path", "It is slow", "It resets the form", "It sends the data"], 0, "Explain the error and keep the button usable."),
      q5("web-fm-q8", "hard", "What does noValidate do on a form?", ["Turns off native validation", "Sends the form", "Clears the fields", "Adds a label"], 0, "Use it when you show your own messages."),
      q5("web-fm-q9", "hard", "What is a CSRF token for?", ["Proving the request came from your page", "Encrypting the password", "Hiding the action", "Caching the form"], 0, "Server checks the token with the session."),
      q5("web-fm-q10", "hard", "Why keep a form usable without JavaScript?", ["The core action still works when a script fails", "It looks better", "It is faster", "It needs no server"], 0, "Progressive enhancement protects the main task.")
    ]
  },
  {
    id: "web-a11y",
    title: "Accessibility and semantics",
    level: "Intermediate",
    minutes: 12,
    intro: "An accessible page works with a keyboard and a screen reader. A real button is focusable and has a role. A colour must not be the only signal. Focus must be visible.",
    points: ["Keep a visible focus ring on every control.", "Do not remove an outline without a clear replacement.", "Give each image a useful alt value, or an empty one for decoration."],
    code: '<button aria-expanded={open} aria-controls="panel">Details</button>\n<div id="panel" hidden={!open}>...</div>',
    questions: [
      q5("web-a11y-q1", "easy", "Which element is keyboard focusable by default?", ["button", "div", "span", "p"], 0, "A button works with Tab and Enter."),
      q5("web-a11y-q2", "easy", 'What does alt="" mean?', ["The image is decorative", "The image is broken", "The image is a link", "The image is hidden"], 0, "A screen reader skips a decorative image."),
      q5("web-a11y-q3", "easy", "Why keep a visible focus ring?", ["Keyboard users can see where they are", "It looks better", "It is required by CSS", "It slows the page"], 0, "The ring is the keyboard cursor."),
      q5("web-a11y-q4", "medium", "What does aria-expanded do?", ["Reports whether a controlled panel is open", "Opens the panel", "Styles the button", "Hides the text"], 0, "The state is announced to the screen reader."),
      q5("web-a11y-q5", "medium", "Why avoid a div with an onclick as a button?", ["It has no role, focus or key support", "It is slower", "It cannot be styled", "It breaks the layout"], 0, "Use a real button."),
      q5("web-a11y-q6", "medium", "What is a colour contrast minimum for body text?", ["4.5 to 1", "1 to 1", "2 to 1", "10 to 1"], 0, "WCAG AA asks for 4.5 to 1 at normal size."),
      q5("web-a11y-q7", "hard", 'What does aria-live="polite" do?', ["Announces a change without taking focus", "Moves the focus", "Blocks the region", "Hides the text"], 0, "Use it for status messages."),
      q5("web-a11y-q8", "hard", "Why add a skip link?", ["Keyboard users can jump past the nav", "It styles the header", "It loads faster", "It hides the menu"], 0, "It saves many tab presses."),
      q5("web-a11y-q9", "hard", 'What does role="dialog" need along with it?', ["A focus trap and a way to close", "A background image", "A fixed width", "An animation"], 0, "A modal must keep and return the focus."),
      q5("web-a11y-q10", "hard", "Why is colour alone a weak signal?", ["Colour-blind people may miss the meaning", "Colour is slow", "Colour costs memory", "Colour needs CSS"], 0, "Add text, an icon or a pattern.")
    ]
  },
  {
    id: "web-react",
    title: "React components and state",
    level: "Intermediate",
    minutes: 14,
    intro: "A React component is a function that returns elements. Props flow down. State belongs to the component and a state change triggers a render. A list needs a stable key.",
    points: ["Never change state directly. Call the setter.", "A key must be stable and unique in the list.", "A state update is not visible in the same render."],
    code: "function Counter() {\n  const [n, setN] = useState(0)\n  return <button onClick={() => setN(n + 1)}>{n}</button>\n}",
    questions: [
      q5("web-r-q1", "easy", "What does useState return?", ["The value and a setter", "Only the value", "A promise", "A ref"], 0, "The pair comes from the hook."),
      q5("web-r-q2", "easy", "What happens when state changes?", ["The component renders again", "The page reloads", "The state resets", "The props change"], 0, "React schedules a new render."),
      q5("web-r-q3", "easy", "Why does a list need a key?", ["React can match items across renders", "The list must be sorted", "Keys set the style", "Keys load data"], 0, "A stable key keeps the item identity."),
      q5("web-r-q4", "medium", "Why is setN(n + 1) risky twice in a row?", ["Both calls read the same old n", "It renders twice", "It throws", "It resets state"], 0, "Use the updater setN(v => v + 1)."),
      q5("web-r-q5", "medium", "When does useEffect run with an empty dependency list?", ["Once after the first render", "On every render", "Never", "Before the first render"], 0, "The empty list means no dependency."),
      q5("web-r-q6", "medium", "What is the difference between props and state?", ["Props come from the parent, state belongs to the component", "Props change, state does not", "State is global", "Props are async"], 0, "Props are input. State is local memory."),
      q5("web-r-q7", "hard", "Why does a stale closure happen in an effect?", ["The effect captured an old value", "React caches the DOM", "The state is frozen", "The effect is async"], 0, "Add the value to the dependency list."),
      q5("web-r-q8", "hard", "What does lifting state up mean?", ["Move state to the nearest shared parent", "Move state to the server", "Copy state into props", "Delete the state"], 0, "Two siblings then share one source."),
      q5("web-r-q9", "hard", "What does useMemo do?", ["Caches a computed value between renders", "Caches the DOM", "Stores state", "Runs an effect"], 0, "It skips the work when the inputs stay the same."),
      q5("web-r-q10", "hard", "Why is an index a poor key for a reorderable list?", ["The key moves with the position, not the item", "Indexes are slow", "Keys must be strings", "React forbids it"], 0, "The wrong item can keep the state.")
    ]
  },
  {
    id: "web-http",
    title: "HTTP, APIs and the browser",
    level: "Advanced",
    minutes: 12,
    intro: "HTTP is a request and a response. The method says the intent and the status code reports the result. A cache header can save a whole request. CORS is the browser rule for cross-origin calls.",
    points: ["201 means created, 204 means no content, 401 means not signed in.", "PUT replaces a resource. PATCH changes a part.", "Set a cache header for data that changes slowly."],
    code: 'const res = await fetch("/api/courses", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ title }),\n})\nif (!res.ok) throw new Error(await res.text())',
    questions: [
      q5("web-h-q1", "easy", "What does a 404 status mean?", ["The resource is not found", "The server failed", "The request was blocked", "The response is cached"], 0, "The path does not exist or the item is gone."),
      q5("web-h-q2", "easy", "Which method usually creates a resource?", ["POST", "GET", "DELETE", "HEAD"], 0, "POST sends a new item to a collection."),
      q5("web-h-q3", "easy", "What does fetch return?", ["A promise of a response", "A JSON object", "A string", "A stream only"], 0, "The body needs another await."),
      q5("web-h-q4", "medium", "What does res.ok check?", ["The status is in the 200 to 299 range", "The body is JSON", "The cookie is set", "The cache is warm"], 0, "fetch does not reject on a 4xx or 5xx."),
      q5("web-h-q5", "medium", "What does a 401 status mean?", ["The request is not authenticated", "The server failed", "The page moved", "The body is too large"], 0, "Sign in again, or refresh the token."),
      q5("web-h-q6", "medium", "What is CORS?", ["A browser rule for cross-origin requests", "A server cache", "A JSON format", "A cookie type"], 0, "The server must allow the origin."),
      q5("web-h-q7", "hard", "What does a long max-age do?", ["Lets the browser reuse the response", "Blocks the request", "Encrypts the body", "Compresses the body"], 0, "Add a version or hash to the URL for new files."),
      q5("web-h-q8", "hard", "Why is a token in localStorage a risk?", ["A script injection can read it", "It expires too fast", "It is too large", "It cannot be sent"], 0, "An httpOnly cookie keeps it away from scripts."),
      q5("web-h-q9", "hard", "What does a retry with backoff protect?", ["The server from a flood of retries", "The client from cache", "The body from change", "The token from expiry"], 0, "Wait longer after each failure."),
      q5("web-h-q10", "hard", "What does idempotent mean for PUT?", ["The same request twice gives the same state", "It always returns 200", "It has no body", "It cannot fail"], 0, "A safe retry is possible.")
    ]
  },
  {
    id: "web-perf",
    title: "Performance and rendering",
    level: "Advanced",
    minutes: 12,
    intro: "The browser parses HTML, builds layout, paints and composites. Key metrics are LCP, CLS and INP. A large image or a blocking script can ruin all three. Measure before you change code.",
    points: ["LCP measures when the main content appears.", "CLS measures layout shift, so always set image sizes.", "INP measures the delay before the page answers an input."],
    code: '<img src="hero.webp" width="1200" height="600" loading="lazy" alt="Hero" />',
    questions: [
      q5("web-p-q1", "easy", "What does LCP measure?", ["When the largest visible content appears", "The total download size", "The number of requests", "The CPU load"], 0, "It tracks the main content paint."),
      q5("web-p-q2", "easy", "Why set width and height on an image?", ["To stop layout shift", "To make it load faster", "To add alt text", "To cache it"], 0, "The browser reserves the space before the image loads."),
      q5("web-p-q3", "easy", "What does a minified bundle reduce?", ["The number of bytes sent", "The number of routes", "The DOM size", "The cache"], 0, "Short names and no spaces mean fewer bytes."),
      q5("web-p-q4", "medium", 'What does loading="lazy" do on an image?', ["Defers the load until it is near the viewport", "Loads it twice", "Blocks the page", "Compresses it"], 0, "Do not use it on the hero image."),
      q5("web-p-q5", "medium", "What does code splitting do?", ["Sends only the code a route needs", "Compresses images", "Removes CSS", "Adds a worker"], 0, "The first page gets smaller."),
      q5("web-p-q6", "medium", "What does CLS count?", ["Unexpected movement of visible content", "The size of the HTML", "The number of fonts", "The response time"], 0, "Reserve space for images, ads and fonts."),
      q5("web-p-q7", "hard", "Why can a web font hurt the first paint?", ["The text waits or swaps after the font arrives", "Fonts are large images", "Fonts block the DOM", "Fonts are always cached"], 0, "Use font-display and preload the main font."),
      q5("web-p-q8", "hard", "What does a long main-thread task block?", ["Input and rendering", "Only the network", "Only the cache", "Only the server"], 0, "The page cannot answer while the task runs."),
      q5("web-p-q9", "hard", "What does a CDN improve?", ["The distance to the server", "The size of the image", "The number of routes", "The CSS rules"], 0, "Content comes from a nearby edge."),
      q5("web-p-q10", "hard", "Why measure before you optimise?", ["The bottleneck may not be where you think", "Tools are required", "It makes tests pass", "It reduces the code"], 0, "A profile points to the real cost.")
    ]
  },
  {
    id: "web-security",
    title: "Web security basics",
    level: "Advanced",
    minutes: 13,
    intro: "Most web attacks use the trust a page gives to input. Escape text before you render it, validate on the server, and keep secrets out of the browser. Defence in depth means one bug is not a full breach.",
    points: ["XSS runs your script in another user session.", "SQL injection comes from joining input into a query.", "A secret in front-end code is public."],
    code: "// safe: a parameterised query\nawait db.run('SELECT * FROM users WHERE email = ?', email)",
    questions: [
      q5("web-s-q1", "easy", "What does XSS let an attacker do?", ["Run script in another user session", "Read the database files", "Change the CSS only", "Stop the server"], 0, "The script runs with the page trust."),
      q5("web-s-q2", "easy", "How do you stop SQL injection?", ["Use parameters in the query", "Filter the input by hand", "Hide the error", "Use GET"], 0, "The driver treats the value as data, not code."),
      q5("web-s-q3", "easy", "Where can an API secret stay safe?", ["On the server", "In the front-end bundle", "In a comment", "In localStorage"], 0, "Anything shipped to the browser is public."),
      q5("web-s-q4", "medium", "What does escaping do before you render text?", ["It turns markup characters into plain text", "It compresses the text", "It encrypts the text", "It removes spaces"], 0, "The browser then shows the characters, not tags."),
      q5("web-s-q5", "medium", "What does HTTPS protect?", ["The data in transit", "The data at rest", "The password hash", "The database"], 0, "It stops reading and changes on the wire."),
      q5("web-s-q6", "medium", "Why is an httpOnly cookie safer for a session?", ["Scripts cannot read it", "It never expires", "It is encrypted", "It is smaller"], 0, "XSS cannot steal the token directly."),
      q5("web-s-q7", "hard", "What does a Content-Security-Policy do?", ["Restricts where scripts may load from", "Encrypts the body", "Caches the page", "Sets the cookies"], 0, "It limits the damage of an injected script."),
      q5("web-s-q8", "hard", "What is a timing attack?", ["Using response time to learn a secret", "Sending many requests", "Stealing a cookie", "Injecting a query"], 0, "Compare secrets in constant time."),
      q5("web-s-q9", "hard", "Why hash passwords with a slow algorithm?", ["It makes guessing expensive", "It saves space", "It is reversible", "It needs no salt"], 0, "A fast hash is cheap to brute force."),
      q5("web-s-q10", "hard", "What does least privilege mean?", ["Each part gets only the access it needs", "Every user is an admin", "All services share one key", "Logs are public"], 0, "A bug then reaches less data.")
    ]
  }
];

// server/content/tracks/genai.js
var q6 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var genai_default = [
  {
    id: "genai-model",
    title: "How a language model works",
    level: "Beginner",
    minutes: 11,
    intro: "A language model predicts the next token from the tokens before it. A token is a small piece of text, not always a word. The model has no memory of earlier chats unless you send that text again.",
    points: ["The context window is the maximum number of tokens the model can read at once.", "Temperature changes the sampling, not the training.", "The model has no database. It answers from its weights and your prompt."],
    code: 'prompt = "Explain closures in one sentence."\ntokens = tokenize(prompt)        # about 8 tokens\nreply = model.generate(tokens, temperature=0.2)',
    questions: [
      q6("gen-m-q1", "easy", "What does a language model predict?", ["The next token", "The next sentence only", "A database row", "A file name"], 0, "Generation is repeated next-token prediction."),
      q6("gen-m-q2", "easy", "What is a token?", ["A small piece of text", "A word always", "A paragraph", "A byte"], 0, "A token can be part of a word or several characters."),
      q6("gen-m-q3", "easy", "What is the context window?", ["The maximum text the model can read at once", "The chat history panel", "The model size", "The response time"], 0, "Text beyond the window is not seen."),
      q6("gen-m-q4", "medium", "What does temperature do?", ["Changes how random the next token choice is", "Changes the model weights", "Sets the response length", "Sets the price"], 0, "Low temperature is more repeatable."),
      q6("gen-m-q5", "medium", "Does the model remember your last chat?", ["Only if the text is sent in this request", "Yes, always", "It stores a file", "It reads cookies"], 0, "Memory comes from the context you provide."),
      q6("gen-m-q6", "medium", "What is a hallucination?", ["A fluent answer that is not true", "A server error", "A long answer", "A token limit"], 0, "The model predicts likely text, not verified facts."),
      q6("gen-m-q7", "hard", "Why is a long chat expensive?", ["Every call resends the whole context", "The model grows", "The tokens are cached", "The weights double"], 0, "Cost scales with input plus output tokens."),
      q6("gen-m-q8", "hard", "What does the system prompt do?", ["Sets stable behaviour for the whole chat", "Stores the answer", "Trains the model", "Sets the price"], 0, "The user turn carries the task."),
      q6("gen-m-q9", "hard", "What does a stop sequence do?", ["Ends the output at a given text", "Clears the context", "Retrains the model", "Sets the language"], 0, "The model stops before it writes the marker."),
      q6("gen-m-q10", "hard", "Why is the same prompt not always the same answer?", ["Sampling picks among likely tokens", "The model changes weight", "The network reorders text", "The tokenizer is random"], 0, "Set temperature to zero for a steadier result.")
    ]
  },
  {
    id: "genai-prompts",
    title: "Prompt patterns",
    level: "Beginner",
    minutes: 11,
    intro: "A prompt sets the role, the task, the input and the output format. Few-shot examples show the shape you want. Chain-of-thought asks for intermediate steps. Temperature controls how random the output is.",
    points: ["A system prompt sets stable behaviour. The user turn carries the task.", "Low temperature suits extraction and code. Higher temperature suits ideation.", "Ask for a schema, then validate it."],
    code: "system: You are a careful tutor. Reply in 3 bullets.\nuser: Explain BKT to a beginner.\nformat: JSON {summary, example}",
    questions: [
      q6("gen-p-q1", "easy", "What does a few-shot prompt add?", ["Examples of the task and the expected answer", "A lower temperature", "A longer context window", "A second model"], 0, "Examples show the format and the reasoning style."),
      q6("gen-p-q2", "easy", "What does temperature control?", ["The randomness of the output", "The cost per token", "The context length", "The model size"], 0, "Low temperature is more repeatable."),
      q6("gen-p-q3", "easy", "Which prompt part states the task?", ["The user turn", "The system prompt only", "The model name", "The stop sequence"], 0, "The system sets behaviour and the user asks."),
      q6("gen-p-q4", "medium", "Which prompt is easiest to check automatically?", ["Return JSON with keys summary and steps.", "Write a good explanation.", "Be helpful and clear.", "Explain in your own words."], 0, "A fixed schema can be parsed and validated."),
      q6("gen-p-q5", "medium", "What does chain-of-thought ask for?", ["The intermediate steps", "A shorter answer", "A lower price", "A new chat"], 0, "The steps often improve the final result."),
      q6("gen-p-q6", "medium", "Why give the output format in the prompt?", ["The answer is easier to parse and check", "The model runs faster", "It lowers the price", "It removes errors"], 0, "A clear shape removes guesswork."),
      q6("gen-p-q7", "hard", "What is a zero-shot prompt?", ["A task with no examples", "A prompt with no text", "A prompt with no model", "A prompt with no format"], 0, "You describe the task only."),
      q6("gen-p-q8", "hard", "Why repeat the main instruction at the end of a long prompt?", ["The end is easy for the model to follow", "It costs less", "It removes the context", "It sets the temperature"], 0, "Long context can weaken the first line."),
      q6("gen-p-q9", "hard", "What does a negative instruction often fail at?", ["It names the wrong behaviour, so it can prime it", "It is too long", "It costs more", "It is ignored by the parser"], 0, "Say what to do instead of what to avoid."),
      q6("gen-p-q10", "hard", "Why pin the prompt version in code?", ["A change in the prompt changes the output", "It makes it faster", "It sets the model", "It lowers the token count"], 0, "A version makes a regression easy to find.")
    ]
  },
  {
    id: "genai-output",
    title: "Structured output and validation",
    level: "Beginner",
    minutes: 12,
    intro: "A model can return JSON, but it can also return broken JSON. Ask for a small schema, give one example, and validate the response. On a failure, retry with the error message.",
    points: ["A schema with required keys and types reduces repair work.", "Parse in a try block and retry once with the error.", "Keep a fallback path for a model outage."],
    code: 'schema = {"title": "str", "steps": ["str"], "level": "beginner|advanced"}\nraw = ask(prompt, schema=schema)\ndata = json.loads(raw)  # retry once on error',
    questions: [
      q6("gen-o-q1", "easy", "Why validate the model output?", ["The text may not match the schema", "The model is slow", "It costs more", "It clears the cache"], 0, "Check the shape before you use the data."),
      q6("gen-o-q2", "easy", "What is a good schema size?", ["Small, with only the fields you use", "As large as possible", "One field", "No fields"], 0, "Fewer fields mean fewer errors."),
      q6("gen-o-q3", "easy", "What should you do on a parse error?", ["Retry once with the error text", "Ignore the output", "Start a new model", "Raise the temperature"], 0, "The error tells the model what to fix."),
      q6("gen-o-q4", "medium", "What does a required key in a schema do?", ["Forces the model to include the field", "Sets a default", "Sorts the keys", "Removes the key"], 0, "Validation fails when the key is absent."),
      q6("gen-o-q5", "medium", "Why add one example to a JSON prompt?", ["It shows the exact shape you accept", "It lowers the price", "It removes validation", "It sets the model"], 0, "An example is clearer than a description."),
      q6("gen-o-q6", "medium", "What is a safe fallback when the model fails?", ["A clear error or a stored default", "A second guess", "An empty page", "A retry loop forever"], 0, "Do not loop without a limit."),
      q6("gen-o-q7", "hard", "Why cap the retry count?", ["Each call costs time and money", "The model learns", "The schema changes", "The cache fills"], 0, "Two or three attempts are enough."),
      q6("gen-o-q8", "hard", "What does an enum in a schema prevent?", ["Unexpected values outside the list", "Long answers", "Slow responses", "Token limits"], 0, "Only the listed values are valid."),
      q6("gen-o-q9", "hard", "Why log the raw output on failure?", ["You can see what the model actually sent", "It saves tokens", "It fixes the schema", "It sets the price"], 0, "The raw text shows the real error."),
      q6("gen-o-q10", "hard", "What is a model with a JSON mode still missing?", ["A guarantee that the values are correct", "The keys", "The tokenizer", "The temperature"], 0, "The shape can be right and the content wrong.")
    ]
  },
  {
    id: "genai-rag",
    title: "Retrieval and grounding",
    level: "Intermediate",
    minutes: 12,
    intro: "Retrieval-augmented generation fetches relevant passages and puts them in the prompt. Grounding the answer in sources reduces invented facts. Chunk size controls how much context each passage carries.",
    points: ["Embed the question, find the nearest chunks, then prompt with those chunks.", "Cite the source ids so the answer can be checked.", "Small chunks improve precision. Overlap keeps sentences whole."],
    code: "hits = vectorSearch(embed(question), k=5)\nprompt = buildPrompt(question, hits)\nanswer = model(prompt, cite=hits.map(h => h.id))",
    questions: [
      q6("gen-r-q1", "easy", "What does retrieval add to a prompt?", ["Relevant source passages", "A larger model", "A faster GPU", "A new tokenizer"], 0, "The model answers from the fetched context."),
      q6("gen-r-q2", "easy", "How do you reduce invented facts?", ["Ground the answer in cited sources.", "Raise the temperature.", "Remove the system prompt.", "Ask for a longer answer."], 0, "A grounded answer can be checked against the cited text."),
      q6("gen-r-q3", "easy", "What is a chunk in a RAG system?", ["A passage of a document stored with an embedding", "A model layer", "A user session", "A cache key"], 0, "Chunks are the retrieval unit."),
      q6("gen-r-q4", "medium", "What is an embedding?", ["A vector that stands for the meaning of text", "A compressed file", "A type of prompt", "A token limit"], 0, "Similar meanings sit near each other."),
      q6("gen-r-q5", "medium", "Why add overlap between chunks?", ["It keeps a sentence from being cut in half", "It saves space", "It lowers the price", "It removes duplicates"], 0, "The overlap carries context across a boundary."),
      q6("gen-r-q6", "medium", "What does top-k mean in retrieval?", ["The number of chunks you fetch", "The model size", "The answer length", "The score threshold"], 0, "A small k keeps the prompt short."),
      q6("gen-r-q7", "hard", "Why can a big chunk hurt the answer?", ["The key sentence is buried in noise", "It costs less", "It breaks the model", "It removes citations"], 0, "Small, focused chunks are easier to use."),
      q6("gen-r-q8", "hard", "What does a reranker do?", ["Orders the fetched chunks by relevance", "Creates the embeddings", "Writes the answer", "Cuts the tokens"], 0, "A second pass improves the top of the list."),
      q6("gen-r-q9", "hard", "Why store the source id with each chunk?", ["The answer can show where the claim came from", "It sorts the vectors", "It sets the price", "It caches the call"], 0, "A citation makes the claim checkable."),
      q6("gen-r-q10", "hard", "What should the prompt say when the sources do not answer?", ["Say that the context is not enough", "Guess with confidence", "Ignore the question", "Ask a new question"], 0, "A clear refusal is better than a false fact.")
    ]
  },
  {
    id: "genai-eval",
    title: "Evaluating model output",
    level: "Intermediate",
    minutes: 12,
    intro: "A demo is not a measurement. Build a small test set with known good answers, score every change, and keep the cases that failed. A model grader helps, but a human must check the grader.",
    points: ["A test set needs the questions you care about, not only easy ones.", "Score with a clear rule, such as pass or fail per case.", "Keep a regression set for every bug you fix."],
    code: 'for case in cases:\n    out = run(case.input)\n    score = grade(out, case.expected)\n    results.append({"id": case.id, "score": score})',
    questions: [
      q6("gen-e-q1", "easy", "Why build a test set before tuning a prompt?", ["You need a fixed measure of progress", "It makes the model faster", "It lowers the price", "It removes errors"], 0, "A fixed set shows if a change helps."),
      q6("gen-e-q2", "easy", "What is an accuracy score on a test set?", ["The share of cases that pass", "The model size", "The token count", "The number of prompts"], 0, "Pass or fail per case, then count."),
      q6("gen-e-q3", "easy", "What should a test case include?", ["An input and the expected result", "Only an input", "Only a prompt", "A model name"], 0, "The expected value is the check."),
      q6("gen-e-q4", "medium", "What does a model as a grader risk?", ["It shares the same blind spots", "It is always right", "It costs nothing", "It needs no prompt"], 0, "Check the grader on hand-labelled cases."),
      q6("gen-e-q5", "medium", "Why add a failed case to the regression set?", ["The bug cannot return unseen", "It raises the score", "It shortens the prompt", "It trains the model"], 0, "The set grows with real failures."),
      q6("gen-e-q6", "medium", "What does a side-by-side comparison measure?", ["Which of two outputs people prefer", "The token count", "The latency", "The cache hit rate"], 0, "Preference is a useful signal for tone and clarity."),
      q6("gen-e-q7", "hard", "Why is a single average score not enough?", ["A strong average can hide a broken class of cases", "Averages are always wrong", "It needs more data", "It ignores the price"], 0, "Look at the spread and the worst cases."),
      q6("gen-e-q8", "hard", "What does a groundedness check compare?", ["Each claim in the answer with the source text", "The answer length with the prompt", "The price with the model", "The tokens with the words"], 0, "An unsupported claim is a failure."),
      q6("gen-e-q9", "hard", "Why run the same test set on every model change?", ["A change can fix one case and break another", "The set becomes easier", "The model learns the set", "The price changes"], 0, "Only a fixed set shows a regression."),
      q6("gen-e-q10", "hard", "What is a good first metric for a support bot?", ["The share of answers marked correct and grounded", "The number of words", "The response time only", "The model size"], 0, "Correct and supported is the core job.")
    ]
  },
  {
    id: "genai-agents",
    title: "Tools, agents and workflows",
    level: "Intermediate",
    minutes: 13,
    intro: "A tool call lets the model ask your code to do a job. The code runs, and the result returns to the model. An agent loops on tool calls, so every step needs a limit and a check.",
    points: ["Describe each tool with a clear name and input schema.", "Limit the number of steps in a loop.", "A tool result is data. Validate it before you trust it."],
    code: "step = model.plan(goal, tools=[search, read_file])\nif step.tool:\n    result = run_tool(step.tool, step.args)\n    model.observe(result)",
    questions: [
      q6("gen-a-q1", "easy", "What is a tool call?", ["The model asks your code to run a function", "The model writes code", "The model trains itself", "The model reads a cookie"], 0, "Your code does the work and returns the result."),
      q6("gen-a-q2", "easy", "Why describe the input schema of a tool?", ["The model can build valid arguments", "It makes the tool faster", "It removes errors", "It sets the price"], 0, "A clear schema means fewer bad calls."),
      q6("gen-a-q3", "easy", "Why limit agent steps?", ["A loop can run forever and cost money", "The model gets slower", "The tools expire", "The schema changes"], 0, "A hard cap stops a runaway loop."),
      q6("gen-a-q4", "medium", "Who should check a dangerous action?", ["A person, before it runs", "The model alone", "The tool itself", "No one"], 0, "A human gate protects real systems."),
      q6("gen-a-q5", "medium", "What makes a good tool name?", ["A short verb and a clear object", "A random id", "A long sentence", "A model version"], 0, "The name tells the model when to use it."),
      q6("gen-a-q6", "medium", "What is a workflow instead of an agent?", ["Fixed steps in a set order", "A loop with no limit", "A single prompt", "A model upgrade"], 0, "A workflow is easier to test and control."),
      q6("gen-a-q7", "hard", "Why is a tool result untrusted input?", ["It can contain text that looks like an instruction", "It is always wrong", "It is encrypted", "It is too large"], 0, "Keep tool data separate from instructions."),
      q6("gen-a-q8", "hard", "What does an idempotency key protect in a tool?", ["A repeated call does not repeat the action", "The call runs twice", "The tool is cached", "The model retries"], 0, "A retry with the same key is safe."),
      q6("gen-a-q9", "hard", "Why log every tool call?", ["You can audit what the agent did", "It lowers the price", "It removes the loop", "It sets the schema"], 0, "An audit trail is needed for a real action."),
      q6("gen-a-q10", "hard", "What does a plan step add before the tool call?", ["A visible reason for the next action", "A new model", "A cache entry", "A token cut"], 0, "The reason is easy to review and debug.")
    ]
  },
  {
    id: "genai-safety",
    title: "Safety, bias and privacy",
    level: "Advanced",
    minutes: 12,
    intro: "A model repeats patterns in its training data, including unfair ones. Do not send personal data you do not need. Remove personal data before you send text to a model, and check high-impact output with a person.",
    points: ["Keep personal data out of prompts when you can.", "A model can be confident and wrong about people.", "A high-impact decision needs a human check."],
    code: 'safe_prompt = redact(prompt, ["email", "phone", "address"])\nout = model(safe_prompt)',
    questions: [
      q6("gen-s-q1", "easy", "Why redact personal data before a model call?", ["The data may be stored or logged", "It makes the answer shorter", "It lowers the temperature", "It improves grammar"], 0, "Send only what the task needs."),
      q6("gen-s-q2", "easy", "Where does model bias come from?", ["Patterns in the training data", "The temperature", "The API key", "The token count"], 0, "The model repeats what it learned."),
      q6("gen-s-q3", "easy", "When is a human check needed?", ["For a high-impact decision about a person", "For every short answer", "For a grammar fix", "For a summary"], 0, "A person owns the decision."),
      q6("gen-s-q4", "medium", "What does a prompt injection try to do?", ["Make the model ignore your rules", "Speed up the model", "Reduce the tokens", "Change the schema"], 0, "Untrusted text can carry an instruction."),
      q6("gen-s-q5", "medium", "Why keep the system rules separate from user text?", ["The model can tell rules from content", "It lowers the price", "It removes the bias", "It sets the model"], 0, "Clear roles reduce a takeover."),
      q6("gen-s-q6", "medium", "What is a good rule for a medical question?", ["Give general information and send the person to a doctor", "Diagnose with confidence", "Ignore the question", "Give a drug dose"], 0, "A model must not replace a clinician."),
      q6("gen-s-q7", "hard", "Why is a disclaimer alone weak?", ["It does not stop a harmful answer", "It is too short", "It costs tokens", "It is not allowed"], 0, "Prevention matters more than a warning."),
      q6("gen-s-q8", "hard", "What does a content filter add?", ["A check before and after the model call", "A larger model", "A faster GPU", "A new tokenizer"], 0, "It catches clear policy violations."),
      q6("gen-s-q9", "hard", "Why test a model on different groups?", ["Bias can show only in one group", "It makes the model faster", "It lowers the price", "It removes the prompt"], 0, "A fair average can hide harm."),
      q6("gen-s-q10", "hard", "What does data minimisation mean?", ["Collect and send only the data you need", "Store every log", "Keep all history", "Send the full record"], 0, "Less data means less risk.")
    ]
  },
  {
    id: "genai-cost",
    title: "Cost, latency and reliability",
    level: "Advanced",
    minutes: 12,
    intro: "A model call costs input tokens, output tokens and time. Shorter prompts, caching and a smaller model for easy work cut the bill. A timeout and a fallback keep the product usable.",
    points: ["Output tokens usually cost more than input tokens.", "A cache on a repeated question saves a whole call.", "Set a timeout and a retry limit for every call."],
    code: "if cached := cache.get(key):\n    return cached\nreply = model(prompt, max_tokens=300, timeout=15)\ncache.set(key, reply)",
    questions: [
      q6("gen-c-q1", "easy", "What drives the cost of a call?", ["Input and output tokens", "The number of users", "The browser", "The database"], 0, "More text means more cost."),
      q6("gen-c-q2", "easy", "How do you cut the cost of a repeated question?", ["Cache the answer", "Raise the temperature", "Add more context", "Use a longer prompt"], 0, "A hit needs no model call."),
      q6("gen-c-q3", "easy", "Why set max_tokens?", ["To cap the output length and cost", "To set the model", "To clear the cache", "To raise the speed"], 0, "The answer stops at the limit."),
      q6("gen-c-q4", "medium", "When is a small model the right choice?", ["For simple extraction or classification", "For every hard task", "For long essays", "For code review"], 0, "Use the cheapest model that passes the test set."),
      q6("gen-c-q5", "medium", "Why set a timeout?", ["A slow call must not block the page", "It lowers the tokens", "It raises the temperature", "It sets the schema"], 0, "The user needs a result or a clear error."),
      q6("gen-c-q6", "medium", "What does streaming improve?", ["The time to the first visible token", "The total token count", "The accuracy", "The price"], 0, "The user sees progress at once."),
      q6("gen-c-q7", "hard", "Why does a retry without a limit make an outage worse?", ["It multiplies the load on a failing service", "It raises the temperature", "It removes the cache", "It changes the schema"], 0, "Use backoff and a cap."),
      q6("gen-c-q8", "hard", "What does a fallback model give you?", ["A second path when the first fails", "A lower price always", "A better answer always", "More tokens"], 0, "The product stays usable."),
      q6("gen-c-q9", "hard", "Why compress the retrieved context?", ["Fewer tokens mean less cost and a sharper answer", "It removes the citations", "It raises the temperature", "It breaks the schema"], 0, "Keep the sentences that matter."),
      q6("gen-c-q10", "hard", "What should you measure before you switch models?", ["Quality on your test set and cost per task", "The model name", "The number of layers", "The prompt length only"], 0, "A cheaper model must still pass.")
    ]
  },
  {
    id: "genai-workflow",
    title: "Building a real feature",
    level: "Advanced",
    minutes: 14,
    intro: "A model feature has a prompt, an input contract, a validation step, a fallback and a log. Build the smallest version first and measure it. A model is one part of the system, not the system.",
    points: ["Define the input and the output before you write the prompt.", "Log the prompt version, the model and the result.", "Give the user a way to correct a wrong answer."],
    code: 'out = model(prompt_v3, input=lesson_text)\nchecked = validate(out)\nif not checked.ok:\n    out = fallback(lesson_text)\nlog_run(user_id, prompt_version="v3", ok=checked.ok)',
    questions: [
      q6("gen-w-q1", "easy", "What should you define before the prompt?", ["The input and output contract", "The GPU type", "The font", "The database"], 0, "A clear contract shapes the prompt."),
      q6("gen-w-q2", "easy", "Why log the prompt version?", ["You can trace a change in quality", "It lowers the price", "It raises the speed", "It removes errors"], 0, "A version links output to a known prompt."),
      q6("gen-w-q3", "easy", "What is the smallest useful first version?", ["One clear task with a check", "Every feature at once", "A full agent", "A fine-tuned model"], 0, "Start small and measure."),
      q6("gen-w-q4", "medium", "Why give the user a way to correct output?", ["A wrong answer needs a fast fix path", "It lowers the cost", "It raises the temperature", "It removes the log"], 0, "Real use finds the gaps a test set misses."),
      q6("gen-w-q5", "medium", "What should the fallback do?", ["Still complete the core task", "Show a blank screen", "Retry forever", "Ask for a new model"], 0, "The user must be able to finish."),
      q6("gen-w-q6", "medium", "Why separate the prompt from the code?", ["You can change it without a rebuild", "It runs faster", "It lowers the tokens", "It removes the schema"], 0, "A prompt file is easier to test and review."),
      q6("gen-w-q7", "hard", "What does an offline evaluation miss?", ["How real users phrase the task", "The token count", "The response time", "The model size"], 0, "Collect real inputs and add them to the set."),
      q6("gen-w-q8", "hard", "Why keep a human in a review loop for a new feature?", ["The model fails in ways the test set misses", "It lowers the price", "It raises the speed", "It removes the prompt"], 0, "A sample of real output shows the truth."),
      q6("gen-w-q9", "hard", "What does a clear error message need?", ["What failed and what the person can do", "The full stack trace", "The model name only", "A retry button only"], 0, "Say the cause and the next step."),
      q6("gen-w-q10", "hard", "Why measure the task, not the model?", ["The product goal is the finished task", "The model is always the same", "The model has no cost", "The task has no test"], 0, "A better model can still miss the goal.")
    ]
  }
];

// server/content/tracks/linux.js
var q7 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var linux_default = [
  {
    id: "linux-shell",
    title: "Shell basics",
    level: "Beginner",
    minutes: 10,
    intro: "A shell runs commands. A pipe sends the output of one command to the input of the next. `grep` filters lines. `chmod 755` gives the owner full rights and others read and execute.",
    points: ["`>` writes a file. `>>` appends.", "`ls | grep log` filters the listing.", "`chmod 644` is a normal file mode: read and write for the owner, read for others."],
    code: "grep -c error app.log\nps aux | grep node\nchmod 755 deploy.sh",
    questions: [
      q7("lin-s-q1", "easy", "What does a pipe do?", ["Sends output of one command as input to the next", "Stops a process", "Copies a file", "Lists files"], 0, "The pipe connects the two programs."),
      q7("lin-s-q2", "easy", "What does chmod 644 allow?", ["Owner read and write, others read", "Everyone full access", "Owner execute only", "No access"], 0, "The digits are owner, group and other permissions."),
      q7("lin-s-q3", "easy", "What does cd .. do?", ["Moves to the parent directory", "Lists the directory", "Copies a folder", "Deletes a folder"], 0, "Two dots mean the parent folder."),
      q7("lin-s-q4", "medium", "What is the difference between > and >>?", ["> overwrites, >> appends", "> appends, >> overwrites", "They are the same", "> reads, >> writes"], 0, "The double arrow adds to the end of the file."),
      q7("lin-s-q5", "medium", "What does grep do?", ["Prints the lines that match a pattern", "Sorts the file", "Counts words", "Deletes lines"], 0, "grep filters text by a pattern."),
      q7("lin-s-q6", "medium", "What does pwd print?", ["The current directory path", "The home folder", "The file list", "The user name"], 0, "pwd shows where you are."),
      q7("lin-s-q7", "hard", "What does the exit status 0 mean?", ["Success", "A general error", "The command is missing", "A warning"], 0, "Zero is success. Any other value is a failure."),
      q7("lin-s-q8", "hard", "What does 2> errors.txt do?", ["Sends the error output to a file", "Sends the normal output to a file", "Reads from a file", "Deletes the file"], 0, "File descriptor 2 is standard error."),
      q7("lin-s-q9", "hard", "What does xargs do?", ["Builds command arguments from input", "Sorts the input", "Compresses the input", "Starts a shell"], 0, "It turns lines into arguments for the next command."),
      q7("lin-s-q10", "hard", 'Why quote a variable in `"$file"`?', ["It keeps spaces in the value as one argument", "It converts to text", "It runs faster", "It removes a newline"], 0, "An unquoted value splits on spaces.")
    ]
  },
  {
    id: "linux-files",
    title: "Files, paths and permissions",
    level: "Beginner",
    minutes: 11,
    intro: "`~` is your home directory. `cp` copies, `mv` moves or renames. `ps` lists processes and `kill` sends a signal. A background process keeps running after the shell prompt returns only if it is detached or the shell stays open.",
    points: ["Relative paths start from the current working directory.", "`kill -9` cannot be caught. Try a normal term first.", "`du -sh` shows the size of a directory tree."],
    code: "pwd\ncp notes.md backup/\nmv old.txt new.txt\nps -ef | grep node",
    questions: [
      q7("lin-f-q1", "easy", "What does mv do?", ["Moves or renames a file", "Copies a file", "Deletes a file", "Lists a directory"], 0, "A rename is a move inside the same path."),
      q7("lin-f-q2", "easy", "What does ~ mean in a path?", ["Your home directory", "The root directory", "The current directory", "A temporary folder"], 0, "The shell expands it to $HOME."),
      q7("lin-f-q3", "easy", "Which command makes a new directory?", ["mkdir", "touch", "rmdir", "cd"], 0, "mkdir creates the folder."),
      q7("lin-f-q4", "medium", "Which signal should you try before kill -9?", ["SIGTERM (kill)", "SIGKILL (kill -9)", "SIGHUP", "SIGSTOP"], 0, "SIGTERM lets the process clean up."),
      q7("lin-f-q5", "medium", "What does chmod u+x script.sh do?", ["Adds execute for the owner", "Removes execute", "Adds execute for all", "Changes the owner"], 0, "u is the owner, and +x adds execute."),
      q7("lin-f-q6", "medium", "What does the first column of ls -l show?", ["The file type and permissions", "The owner name", "The size", "The date"], 0, "The ten characters are type and permission bits."),
      q7("lin-f-q7", "hard", "What is a hard link?", ["A second name for the same file data", "A copy of the file", "A shortcut path", "A compressed file"], 0, "Both names point to one inode."),
      q7("lin-f-q8", "hard", "What does rm -r do that rm does not?", ["It removes a directory and its contents", "It asks first", "It moves to trash", "It removes hidden files only"], 0, "Recursion enters the folder tree."),
      q7("lin-f-q9", "hard", "What does df -h report?", ["Free space per file system", "The process list", "Open ports", "The kernel version"], 0, "df is for disk space. du is for a folder size."),
      q7("lin-f-q10", "hard", "What does a sticky bit on /tmp do?", ["Only the owner can delete a file", "Everyone can delete", "The folder is read-only", "The folder is hidden"], 0, "It protects shared temporary files.")
    ]
  },
  {
    id: "linux-text",
    title: "Text tools: grep, sed and awk",
    level: "Beginner",
    minutes: 12,
    intro: "A Linux box turns text into answers with small tools. `grep` finds lines, `sed` changes them, `awk` computes fields, `sort` orders them and `uniq -c` counts. A pipeline chains them.",
    points: ["`grep -c` counts matches. `grep -v` inverts the filter.", '`awk "{print $2}"` prints the second field.', "`sort | uniq -c` counts each distinct line."],
    code: 'awk -F, "{print $2}" sales.csv | sort | uniq -c | sort -rn | head',
    questions: [
      q7("lin-t-q1", "easy", "Which command finds lines that match a pattern?", ["grep", "sed", "awk", "sort"], 0, "grep filters by pattern."),
      q7("lin-t-q2", "easy", "Which command changes text in a stream?", ["sed", "grep", "head", "wc"], 0, "sed edits lines as they pass."),
      q7("lin-t-q3", "easy", "Which command prints the first lines of a file?", ["head", "tail", "cat", "less"], 0, "head shows the start, tail shows the end."),
      q7("lin-t-q4", "medium", 'What does awk "{print $2}" print?', ["The second field of each line", "The second line", "Two fields", "The second character"], 0, "Dollar two is the second whitespace field."),
      q7("lin-t-q5", "medium", "What does grep -v do?", ["Prints lines that do not match", "Counts matches", "Shows the line number", "Ignores case"], 0, "It inverts the filter."),
      q7("lin-t-q6", "medium", "What does `sort | uniq -c` give?", ["A count for each distinct line", "The sorted file only", "The duplicate lines only", "The total line count"], 0, "uniq needs sorted input to count correctly."),
      q7("lin-t-q7", "hard", "What does sed -i do?", ["Changes the file in place", "Prints to the screen only", "Ignores case", "Makes a backup only"], 0, "The edit is written back to the file."),
      q7("lin-t-q8", "hard", "What does awk -F, change?", ["The field separator", "The output file", "The sort order", "The line count"], 0, "Fields are split at the comma."),
      q7("lin-t-q9", "hard", "Why is uniq not a full duplicate finder?", ["It only removes adjacent duplicates", "It ignores case", "It needs a file", "It counts fields"], 0, "Sort the input first."),
      q7("lin-t-q10", "hard", "What does xargs -n 1 do?", ["Runs the command once per input line", "Runs it once with all lines", "Sorts the input", "Prints the input"], 0, "The batch size is one.")
    ]
  },
  {
    id: "linux-process",
    title: "Processes, signals and jobs",
    level: "Intermediate",
    minutes: 12,
    intro: "Every program runs as a process with a PID. `ps` shows them, `top` shows live use, and `kill` sends a signal. The shell also runs jobs: `&` starts one in the background and `fg` brings it back.",
    points: ["SIGTERM asks a process to stop. SIGKILL cannot be caught.", "A zombie is a finished process that the parent has not reaped.", "`nohup cmd &` keeps a job after you log out."],
    code: "ps aux | grep node\nkill -TERM 4242\nnohup python job.py > out.log 2>&1 &",
    questions: [
      q7("lin-p-q1", "easy", "What is a PID?", ["The process id", "A file path", "A port number", "A user id"], 0, "The kernel identifies each process by its PID."),
      q7("lin-p-q2", "easy", "What does Ctrl+C send?", ["SIGINT", "SIGKILL", "SIGHUP", "SIGSTOP"], 0, "The interrupt asks the process to stop."),
      q7("lin-p-q3", "easy", "What does the & at the end of a command do?", ["Runs it in the background", "Runs it twice", "Pipes the output", "Stops it"], 0, "The shell returns the prompt at once."),
      q7("lin-p-q4", "medium", "What does SIGHUP often mean for a service?", ["Reload the configuration", "Kill at once", "Pause", "Change the user"], 0, "Many daemons reread their config on HUP."),
      q7("lin-p-q5", "medium", "What does top show?", ["Live CPU and memory use per process", "The file list", "The disk size", "Open ports"], 0, "The view updates as you watch."),
      q7("lin-p-q6", "medium", "What does nice do?", ["Changes the CPU priority of a process", "Stops the process", "Renames it", "Copies it"], 0, "A higher nice value means lower priority."),
      q7("lin-p-q7", "hard", "What is a zombie process?", ["A finished process still in the table", "A process with no parent", "A stopped process", "A root process"], 0, "The parent must read the exit status."),
      q7("lin-p-q8", "hard", "What does kill -9 skip?", ["Any cleanup the process would do", "The process lookup", "The permission check", "The signal queue"], 0, "The kernel ends it at once."),
      q7("lin-p-q9", "hard", "What does fg do?", ["Brings a background job to the foreground", "Starts a new job", "Kills a job", "Lists jobs"], 0, "The job takes the terminal again."),
      q7("lin-p-q10", "hard", "Why redirect both stdout and stderr for a background job?", ["Nothing is lost when the terminal closes", "It runs faster", "It lowers the priority", "It removes the log"], 0, "2>&1 sends errors to the same file.")
    ]
  },
  {
    id: "linux-users",
    title: "Users, groups and sudo",
    level: "Intermediate",
    minutes: 11,
    intro: "Linux users have a UID and a group. `sudo` runs one command as root. A file has an owner, a group and three permission sets. Give the smallest access that the job needs.",
    points: ["`id` shows your uid, gid and groups.", "`sudo -l` lists what you may run.", "A user in the sudo group can run commands as root on many systems."],
    code: "id\nsudo -l\nsudo useradd -m priya\nsudo usermod -aG docker priya",
    questions: [
      q7("lin-u-q1", "easy", "What does sudo do?", ["Runs one command as another user, usually root", "Starts a new shell", "Changes the password", "Lists the users"], 0, "The command runs with more rights for that call."),
      q7("lin-u-q2", "easy", "What does the owner permission apply to?", ["The user who owns the file", "Everyone", "The group", "The root user only"], 0, "Owner, group and other are the three sets."),
      q7("lin-u-q3", "easy", "Which command creates a user?", ["useradd", "addgroup", "passwd", "whoami"], 0, "useradd adds the account."),
      q7("lin-u-q4", "medium", "What does usermod -aG docker priya do?", ["Adds priya to the docker group without dropping other groups", "Removes her from docker", "Creates the group", "Changes her shell"], 0, "The -a keeps the existing groups."),
      q7("lin-u-q5", "medium", "What does id print?", ["Your uid, gid and group list", "Your home path", "Your shell", "Your history"], 0, "It shows the identity the kernel uses."),
      q7("lin-u-q6", "medium", "Why avoid chmod 777?", ["It gives write access to every user", "It is slow", "It removes the owner", "It breaks the file"], 0, "Anyone can change the file."),
      q7("lin-u-q7", "hard", "What does sudoers define?", ["Who may run what as which user", "The user list only", "The file modes", "The network rules"], 0, "The rules control the sudo rights."),
      q7("lin-u-q8", "hard", "What does a setuid bit on an executable do?", ["It runs with the owner rights", "It hides the file", "It makes it read-only", "It copies it"], 0, "It is used with care for a few tools."),
      q7("lin-u-q9", "hard", "What does visudo protect?", ["The sudoers syntax", "The password file", "The group list", "The shell history"], 0, "A syntax error in sudoers can lock you out."),
      q7("lin-u-q10", "hard", "What does least privilege mean for a service?", ["Run it as a user with only the needed access", "Run it as root", "Give it the sudo group", "Share one account"], 0, "A bug then reaches less.")
    ]
  },
  {
    id: "linux-network",
    title: "Networking basics",
    level: "Intermediate",
    minutes: 12,
    intro: "A host has an address and a port. DNS turns a name into an address. `curl` tests an HTTP call, `ss` lists listening ports, and `ping` checks reachability. A firewall decides which traffic passes.",
    points: ["A port identifies a service on a host.", "127.0.0.1 is the local machine only.", "A listening service must bind an address and a port."],
    code: "ss -ltnp\ncurl -I https://example.com\ndig example.com +short",
    questions: [
      q7("lin-n-q1", "easy", "What does a port identify?", ["A service on a host", "A file", "A user", "A process id"], 0, "The address plus the port finds the service."),
      q7("lin-n-q2", "easy", "What is 127.0.0.1?", ["The local machine", "A public address", "A gateway", "A DNS server"], 0, "Only this host can reach it."),
      q7("lin-n-q3", "easy", "What does DNS do?", ["Turns a name into an address", "Encrypts traffic", "Opens a port", "Starts a service"], 0, "The resolver asks for the record."),
      q7("lin-n-q4", "medium", "What does curl -I fetch?", ["The response headers only", "The full body", "A file", "A cookie jar"], 0, "A HEAD request returns the metadata."),
      q7("lin-n-q5", "medium", "What does ss -ltnp show?", ["Listening TCP sockets with the process", "The routing table", "The DNS cache", "The open files"], 0, "The flags select TCP, listening and process info."),
      q7("lin-n-q6", "medium", "Why does a service on 127.0.0.1 fail from another machine?", ["It only listens on the loopback address", "The port is closed", "The firewall blocks it", "DNS is wrong"], 0, "Bind 0.0.0.0 or the real address to accept remote calls."),
      q7("lin-n-q7", "hard", "What does a 502 from a proxy usually mean?", ["The upstream service is down or slow", "The client is not signed in", "The URL is wrong", "The DNS failed"], 0, "The proxy could not get a good answer."),
      q7("lin-n-q8", "hard", "What does tail -f on a log help with?", ["Watching new lines as they arrive", "Editing the file", "Count the lines", "Sort the file"], 0, "It follows the file."),
      q7("lin-n-q9", "hard", "What does a firewall rule with DROP do?", ["Silently discards the packets", "Rejects with an error", "Accepts the packets", "Logs and accepts"], 0, "The client gets no reply."),
      q7("lin-n-q10", "hard", "What does MTU control?", ["The largest packet size", "The port range", "The DNS timeout", "The route count"], 0, "A large packet may need fragmentation.")
    ]
  },
  {
    id: "linux-scripts",
    title: "Bash scripting",
    level: "Advanced",
    minutes: 13,
    intro: "A script is a file of commands with a shebang line. `set -euo pipefail` stops on an error, an unset name and a failed pipe step. Check inputs and quote every path.",
    points: ["`$1` is the first argument. `$#` is the count.", "`set -e` exits on a failing command.", "Quote a path so spaces do not split it."],
    code: '#!/usr/bin/env bash\nset -euo pipefail\nsrc="$1"\n[ -f "$src" ] || { echo "missing $src"; exit 1; }\nwc -l "$src"',
    questions: [
      q7("lin-sc-q1", "easy", "What is a shebang line?", ["The first line that names the interpreter", "A comment only", "The script name", "The exit code"], 0, "The kernel reads it to pick the program."),
      q7("lin-sc-q2", "easy", "What is $1 in a script?", ["The first argument", "The script name", "The exit code", "The process id"], 0, "Positional arguments start at one."),
      q7("lin-sc-q3", "easy", "What does chmod +x script.sh do?", ["Makes the script executable", "Runs the script", "Copies the script", "Edits the script"], 0, "The file needs execute permission."),
      q7("lin-sc-q4", "medium", "What does set -e do?", ["Exits when a command fails", "Echoes each command", "Sets a variable", "Enables a pipe"], 0, "A failure stops the script."),
      q7("lin-sc-q5", "medium", "What does $# hold?", ["The number of arguments", "The first argument", "The last argument", "The exit code"], 0, "It is the argument count."),
      q7("lin-sc-q6", "medium", 'What does `[ -f "$src" ]` test?', ["That the file exists and is regular", "That it is a folder", "That it is empty", "That it is executable"], 0, "Use -d for a directory and -x for execute."),
      q7("lin-sc-q7", "hard", "What does set -u catch?", ["A read of an unset variable", "A failed pipe", "A syntax error", "A slow command"], 0, "The script exits instead of using an empty value."),
      q7("lin-sc-q8", "hard", "What does ${var:-default} do?", ["Uses default when var is empty or unset", "Sets var", "Deletes var", "Prints var"], 0, "It is a safe fallback."),
      q7("lin-sc-q9", "hard", 'What does trap "cleanup" EXIT do?', ["Runs cleanup when the script ends", "Stops the script", "Ignores the exit", "Starts a process"], 0, "Every exit path runs the handler."),
      q7("lin-sc-q10", "hard", "Why check `command -v tool` before a call?", ["The script fails clearly when the tool is missing", "It runs the tool", "It installs the tool", "It caches the tool"], 0, "A clear check beats a confusing error.")
    ]
  },
  {
    id: "linux-systemd",
    title: "Services, systemd and logs",
    level: "Advanced",
    minutes: 12,
    intro: "systemd starts services and keeps them running. A unit file describes the command, the user and the restart rule. `systemctl` controls the unit and `journalctl` reads its logs.",
    points: ["`systemctl status` shows state and recent log lines.", "A unit with Restart=always comes back after a crash.", "`journalctl -u name -f` follows one service."],
    code: "[Service]\nExecStart=/opt/app/start.sh\nUser=app\nRestart=always",
    questions: [
      q7("lin-sy-q1", "easy", "Which command starts a service now?", ["systemctl start app", "systemctl status app", "systemctl enable app", "systemctl log app"], 0, "start runs it in this session."),
      q7("lin-sy-q2", "easy", "Which command reads the service log?", ["journalctl -u app", "systemctl log app", "tail /var/log/app", "dmesg -u app"], 0, "journalctl filters by unit."),
      q7("lin-sy-q3", "easy", "What does enable do?", ["Starts the unit at boot", "Starts it now", "Stops it", "Renames it"], 0, "enable links the unit into the boot target."),
      q7("lin-sy-q4", "medium", "What does Restart=always do?", ["Restarts the service after it exits", "Restarts the machine", "Reloads the config", "Stops the service"], 0, "It keeps the service available."),
      q7("lin-sy-q5", "medium", "What does daemon-reload do?", ["Reads the changed unit files again", "Restarts every service", "Clears the logs", "Stops the daemon"], 0, "Run it after you edit a unit."),
      q7("lin-sy-q6", "medium", "What does User=app in a unit do?", ["Runs the service as that user", "Creates the user", "Grants root", "Sets the home path"], 0, "The service gets only that user rights."),
      q7("lin-sy-q7", "hard", "Why check the exit code in journalctl?", ["It shows why the service stopped", "It sets the log level", "It restarts the unit", "It clears the log"], 0, "The code points to the failure."),
      q7("lin-sy-q8", "hard", "What does a timer unit replace?", ["A cron job", "A service", "A socket", "A mount"], 0, "systemd timers schedule work."),
      q7("lin-sy-q9", "hard", "What does After=network.target mean?", ["Start after the network target is reached", "Start before it", "Require a network", "Stop with it"], 0, "The order is set by the dependency."),
      q7("lin-sy-q10", "hard", "Why keep logs out of the unit file?", ["journald stores and rotates them", "The unit would be too long", "Logs block the start", "Logs need root"], 0, "One log store is easier to search.")
    ]
  },
  {
    id: "linux-perf",
    title: "Debugging and performance",
    level: "Advanced",
    minutes: 13,
    intro: "Find the bottleneck before you change anything. `top` and `free` show load and memory, `df` shows disk, and `strace` shows system calls. A slow machine is often short of one resource, not all of them.",
    points: ["A high load average with low CPU can mean waiting on I/O.", "`df -h` shows a full disk before an app fails.", "Read the error line first, not the whole log."],
    code: "uptime\nfree -h\ndf -h\njournalctl -p err -n 50",
    questions: [
      q7("lin-pf-q1", "easy", "Which command shows free memory?", ["free -h", "df -h", "du -h", "top -m"], 0, "free reports the memory use."),
      q7("lin-pf-q2", "easy", "Which command shows disk space?", ["df -h", "free -h", "ps -ef", "ss -l"], 0, "df reports each file system."),
      q7("lin-pf-q3", "easy", "Where do systemd service errors appear?", ["The journal", "The shell history", "The DNS cache", "The crontab"], 0, "journalctl holds the unit output."),
      q7("lin-pf-q4", "medium", "What does a high load average with idle CPU suggest?", ["Waiting on disk or network", "A fast CPU", "Too much memory", "A full log"], 0, "Tasks wait in an uninterruptible state."),
      q7("lin-pf-q5", "medium", "What does strace show?", ["The system calls of a process", "The open ports", "The free space", "The user list"], 0, "It shows where a process blocks."),
      q7("lin-pf-q6", "medium", "What does journalctl -p err do?", ["Shows error level entries", "Clears the log", "Restarts the unit", "Follows the log"], 0, "The priority filter drops lower levels."),
      q7("lin-pf-q7", "hard", "What does a process in D state mean?", ["It waits on I/O", "It is stopped", "It is a zombie", "It is a daemon"], 0, "The wait cannot be interrupted."),
      q7("lin-pf-q8", "hard", "Why check the inode count on a full disk?", ["A disk can run out of inodes before space", "Inodes take the space", "df hides them", "They count the users"], 0, "Many small files use many inodes."),
      q7("lin-pf-q9", "hard", "What does perf top show?", ["Functions that use the most CPU", "The disk queue", "The network routes", "The memory map"], 0, "It samples the running code."),
      q7("lin-pf-q10", "hard", "Why check the log before the config?", ["The log names the real failure", "The config is always wrong", "The log is shorter", "The config is cached"], 0, "Start from the evidence.")
    ]
  }
];

// server/content/tracks/english.js
var q8 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var english_default = [
  {
    id: "eng-email",
    title: "Clear email writing",
    level: "Beginner",
    minutes: 9,
    intro: "A working email has a specific subject, one clear ask and a short body. Put the ask in the first two lines. Use the active voice and name the person who acts.",
    points: ["A subject with the action and the deadline gets faster replies.", "One email, one ask. Split the rest into a second message.", 'Use the active voice: "Please send the file", not "The file should be sent".'],
    code: "Subject: Approve the Q3 budget by Friday\n\nHi Ravi,\nPlease approve the Q3 budget by Friday 5 PM. ...",
    questions: [
      q8("eng-e-q1", "easy", "What makes a subject line useful?", ["The action and the deadline", "A greeting", "The sender name", "A long summary"], 0, "The reader can judge urgency at once."),
      q8("eng-e-q2", "easy", "Which sentence uses the active voice?", ["Please send the report by Thursday.", "The report should be sent by Thursday.", "The report will be reviewed.", "Sending of the report is required."], 0, "The subject does the action."),
      q8("eng-e-q3", "easy", "Where does the main ask go?", ["In the first two lines", "At the end of a long paragraph", "In the signature", "In the subject only"], 0, "Busy readers may stop early."),
      q8("eng-e-q4", "medium", "How many asks should one email carry?", ["One main ask", "As many as possible", "Three or four", "None"], 0, "A single ask gets a clear reply."),
      q8("eng-e-q5", "medium", "Which closing is clearest?", ["Please confirm by Friday.", "Let me know.", "Thoughts?", "Thanks in advance for your cooperation."], 0, "A clear action and a clear time."),
      q8("eng-e-q6", "medium", "Why keep the body short?", ["The reader can act sooner", "It looks casual", "It needs no subject", "It saves paper"], 0, "Short text respects the reader time."),
      q8("eng-e-q7", "hard", "What is a good reply to a vague request?", ["Ask one specific question with the options", "Ignore it", "Send a long report", "Apologise for the delay"], 0, "One clear question moves the work forward."),
      q8("eng-e-q8", "hard", "Which sentence is the most direct?", ["Send me the file by 5 PM.", "The file is needed by 5 PM.", "It would be great if the file could be sent.", "Perhaps the file could be shared."], 0, "The direct active form is clear and still polite."),
      q8("eng-e-q9", "hard", "Why name the owner in an email?", ["Work moves when one person owns the next step", "It sounds formal", "It fills the space", "It hides the ask"], 0, "A named owner removes doubt."),
      q8("eng-e-q10", "hard", 'What does "reply all" cost in a large thread?', ["Time and attention for people who do not act", "Nothing", "Better decisions", "Faster replies"], 0, "Keep only the people who need the message.")
    ]
  },
  {
    id: "eng-tone",
    title: "Tone and structure",
    level: "Beginner",
    minutes: 9,
    intro: "Plain tone is direct and polite. Say the point first, then the reason, then the next step. Replace formal filler with short verbs. An apology names the problem and the fix.",
    points: ["BLUF: bottom line up front.", 'Cut "please be advised" and "as per".', "Name the next step and the owner."],
    code: "Point: The release moves to Monday.\nReason: The login fix needs one more test.\nNext: Priya signs off Friday.",
    questions: [
      q8("eng-t-q1", "easy", "What does BLUF mean?", ["Bottom line up front", "Brief list of unfinished facts", "Best line used first", "Basic layout for updates"], 0, "The main point comes first."),
      q8("eng-t-q2", "easy", "Which phrase can you cut?", ["Please be advised", "Please review", "Thank you", "The deadline is Friday"], 0, "It adds words, not meaning."),
      q8("eng-t-q3", "easy", "What should a status update end with?", ["The next step and its owner", "A long apology", "A list of every risk", "A request for feedback"], 0, "A clear owner and action move the work forward."),
      q8("eng-t-q4", "medium", "Which tone fits a delay notice?", ["Direct and calm", "Angry", "Joking", "Formal and vague"], 0, "State the delay and the fix."),
      q8("eng-t-q5", "medium", "What does a good apology include?", ["The problem and the fix", 'Only "sorry"', "A long explanation", "A promise only"], 0, "The reader needs the next step."),
      q8("eng-t-q6", "medium", "Which sentence is the shortest clear version?", ["We need two more days.", "At this point in time, we require an additional two days.", "It may be the case that more time is needed.", "Additional time would be appreciated."], 0, "Short verbs and plain words."),
      q8("eng-t-q7", "hard", 'Why can "with all due respect" cause a problem?', ["It often signals a sharp disagreement", "It is too formal", "It is a grammar error", "It is too short"], 0, "Say the point directly and respectfully."),
      q8("eng-t-q8", "hard", 'What does a good "no" include?', ["A clear no and an alternative", "A maybe", "A long delay", "A new request"], 0, "A clear no plus a path forward keeps trust."),
      q8("eng-t-q9", "hard", "Why avoid sarcasm at work?", ["It is easy to misread in text", "It is grammatically wrong", "It is too short", "It needs a subject"], 0, "Text has no tone of voice."),
      q8("eng-t-q10", "hard", "What makes feedback easy to act on?", ["A specific example and a clear change", "A general comment", "A private hint", "A long story"], 0, "A specific example shows what to keep or change.")
    ]
  },
  {
    id: "eng-grammar",
    title: "Grammar essentials",
    level: "Beginner",
    minutes: 10,
    intro: "A clear sentence has a subject and a verb that agree. Use the simple past for a finished action and the present perfect for a result that still matters. Keep one idea per sentence.",
    points: ["He goes, but they go. The verb agrees with the subject.", 'Use "since" with a point in time and "for" with a length of time.', "A comma cannot join two full sentences."],
    code: "She has worked here since 2022.\nThey have worked here for three years.",
    questions: [
      q8("eng-g-q1", "easy", "Which sentence is correct?", ["She goes to the office daily.", "She go to the office daily.", "She going to the office daily.", "She gone to the office daily."], 0, "A third-person singular subject takes -s."),
      q8("eng-g-q2", "easy", "Which word joins two full sentences correctly?", ["because", "and then", ",", ";"], 0, "A semicolon can join two related full sentences."),
      q8("eng-g-q3", "easy", 'What is the past form of "send"?', ["sent", "sended", "send", "sending"], 0, "Send is irregular."),
      q8("eng-g-q4", "medium", "Which form shows a result that still matters now?", ["I have finished the report.", "I finished the report yesterday.", "I finish the report.", "I was finishing the report."], 0, "The present perfect links the past to now."),
      q8("eng-g-q5", "medium", "Which is correct?", ["I have worked here for three years.", "I have worked here since three years.", "I work here since three years.", "I am working here since three years."], 0, "Use for with a length of time."),
      q8("eng-g-q6", "medium", "What does a comma splice do?", ["Joins two full sentences with only a comma", "Adds a list", "Starts a quote", "Ends a sentence"], 0, "Use a full stop, a semicolon or a conjunction."),
      q8("eng-g-q7", "hard", "Which sentence has a clear pronoun reference?", ["Ravi told Arun that he would send the file.", "Ravi told Arun, and he would send the file.", "He said he would send it.", "Ravi and Arun discussed it and he agreed."], 0, "A clear name removes the doubt about who acts."),
      q8("eng-g-q8", "hard", 'Which is correct after "if" in a real condition?', ["If we ship today, we meet the deadline.", "If we will ship today, we meet the deadline.", "If we shipped today, we meet the deadline.", "If we ship today, we would meet the deadline."], 0, "Use the present form in the if clause."),
      q8("eng-g-q9", "hard", "What is a dangling modifier?", ["A phrase that describes the wrong subject", "A long sentence", "A missing verb", "A repeated word"], 0, "Place the phrase next to the subject it describes."),
      q8("eng-g-q10", "hard", "Why prefer one idea per sentence in work writing?", ["The reader can act on it quickly", "It looks shorter", "It needs no verbs", "It avoids commas"], 0, "Clear sentences lower the chance of a misread.")
    ]
  },
  {
    id: "eng-vocab",
    title: "Word choice and clarity",
    level: "Beginner",
    minutes: 10,
    intro: "A common word is usually the best word. Replace a long phrase with one verb. Keep the same word for the same thing in a document. Plain language is not rude language.",
    points: ['Use "use", not "utilise" or "leverage".', "Name the thing once and keep the name.", "Cut a phrase that adds no information."],
    code: "before: We will utilise the new system to facilitate the process.\nafter: We will use the new system to speed up the process.",
    questions: [
      q8("eng-v-q1", "easy", "Which word is the plain choice?", ["use", "utilise", "leverage", "operationalise"], 0, "The short common word is clearer."),
      q8("eng-v-q2", "easy", 'What does "deadline" mean?', ["The last date to finish", "The start date", "A meeting time", "A document"], 0, "The work must be done by that date."),
      q8("eng-v-q3", "easy", "Which is a specific verb?", ["send", "do", "handle", "process"], 0, "send names the action."),
      q8("eng-v-q4", "medium", 'What does "follow up" mean?', ["Check again later", "Cancel the task", "Start a new task", "Send a copy"], 0, "It means a second contact."),
      q8("eng-v-q5", "medium", "Which sentence is the clearest?", ["The team will review the plan on Monday.", "The plan will undergo review by the team on Monday.", "Review of the plan is scheduled.", "A review will be conducted."], 0, "A clear subject and verb."),
      q8("eng-v-q6", "medium", "Why keep one name for one thing?", ["The reader does not think it is a new item", "It is shorter", "It is formal", "It avoids verbs"], 0, "A new name suggests a new idea."),
      q8("eng-v-q7", "hard", "Which phrase adds no information?", ["in order to", "by Friday", "to Priya", "because of the delay"], 0, '"to" already carries the purpose.'),
      q8("eng-v-q8", "hard", 'What does "ASAP" lose compared with a time?', ["A clear deadline", "Politeness", "The verb", "The subject"], 0, "Give a date and a time."),
      q8("eng-v-q9", "hard", "What is jargon for an outside reader?", ["A term they do not know", "A short sentence", "A common verb", "A clear example"], 0, "Define it once or replace it."),
      q8("eng-v-q10", "hard", "Why does plain language help experts?", ["It removes the work of decoding", "It is shorter to type", "It sounds less smart", "It needs no examples"], 0, "Clear text is fast to read for everyone.")
    ]
  },
  {
    id: "eng-meetings",
    title: "Meetings and discussion",
    level: "Intermediate",
    minutes: 10,
    intro: "A useful meeting has a goal, a short agenda and a clear owner for each action. Say your point, then the reason. Ask one question at a time and let others answer.",
    points: ["Open with the goal and the time you need.", "End with actions, owners and dates.", "A written note after the meeting saves a second meeting."],
    code: "Goal: choose the launch date.\nDecision: 12 March.\nAction: Priya checks QA by 5 March.",
    questions: [
      q8("eng-m-q1", "easy", "What should a meeting start with?", ["The goal", "The minutes", "An apology", "A long update"], 0, "The goal keeps the talk on track."),
      q8("eng-m-q2", "easy", "What does an agenda do?", ["Lists the topics and times", "Records the votes", "Names the room", "Sets the price"], 0, "A short agenda keeps the meeting on track."),
      q8("eng-m-q3", "easy", "What should a meeting end with?", ["Actions, owners and dates", "A new topic", "A long summary", "A joke"], 0, "A clear action list moves the work forward."),
      q8("eng-m-q4", "medium", "How do you disagree politely?", ["Name the point and ask a question", 'Say "you are wrong"', "Stay silent", "Change the topic"], 0, "A question keeps the discussion open."),
      q8("eng-m-q5", "medium", 'What does "take this offline" mean?', ["Discuss it later with fewer people", "End the meeting", "Send an email", "Cancel the task"], 0, "It protects the main agenda."),
      q8("eng-m-q6", "medium", "Why give each action one owner?", ["One person is accountable", "It looks fair", "It fills the note", "It avoids a date"], 0, "Shared ownership often means no owner."),
      q8("eng-m-q7", "hard", "What does a good interruption sound like?", ["One sentence on why it matters now", "A long story", "A change of topic", "A private message"], 0, "Short and relevant."),
      q8("eng-m-q8", "hard", "When should you cancel a meeting?", ["When a written note would do the job", "When the room is busy", "When one person is late", "When the agenda is long"], 0, "Protect everyone time."),
      q8("eng-m-q9", "hard", "What does a decision log solve?", ["The same debate returning next week", "A slow network", "A missing agenda", "A long call"], 0, "The reason and the date are written down."),
      q8("eng-m-q10", "hard", "How do you bring a quiet person into the talk?", ["Ask them a direct, small question", "Talk more", "Skip them", "Ask for a report"], 0, "A small direct question is easy to answer.")
    ]
  },
  {
    id: "eng-present",
    title: "Presentations and demos",
    level: "Intermediate",
    minutes: 11,
    intro: "A talk has a promise, a body and a close. State the point in the first minute. One slide, one idea. A demo needs a safe path and a backup when the network fails.",
    points: ["Open with the problem and the value.", "Say the number, then what it means.", "Rehearse the first and last minute."],
    code: 'Open: "Checkout loses 12% of users at payment."\nBody: three causes, one fix each.\nClose: "We can recover half in six weeks."',
    questions: [
      q8("eng-p-q1", "easy", "What should the first minute do?", ["State the point and the value", "List the team", "Read the agenda", "Show a long chart"], 0, "The audience learns why to listen."),
      q8("eng-p-q2", "easy", "How many ideas per slide?", ["One", "As many as fit", "Three", "Five"], 0, "One idea is easy to remember."),
      q8("eng-p-q3", "easy", "What helps a nervous voice?", ["Slow down and breathe", "Speak faster", "Read every word", "Avoid pauses"], 0, "A slower pace sounds calm and clear."),
      q8("eng-p-q4", "medium", "What should a chart slide show first?", ["The one number that matters", "Every data point", "The source only", "A long table"], 0, "The audience needs the point, not the data."),
      q8("eng-p-q5", "medium", "Why rehearse the close?", ["The last line is what people remember", "It is the shortest part", "It needs no slides", "It hides a mistake"], 0, "A clear close lands the ask."),
      q8("eng-p-q6", "medium", "What does a demo need before it starts?", ["A safe path and a backup", "A live network only", "A long intro", "A new account"], 0, "A recorded backup saves a failing demo."),
      q8("eng-p-q7", "hard", "How do you answer a question you cannot answer?", ["Say so and offer to follow up", "Guess with confidence", "Ignore it", "Change the topic"], 0, "An honest answer keeps trust."),
      q8("eng-p-q8", "hard", "What does a strong close include?", ["The ask and the next step", "A new topic", "A list of thanks", "A long story"], 0, "The audience must know what happens next."),
      q8("eng-p-q9", "hard", "Why cut a slide with three messages?", ["The audience remembers none of them", "It is too long", "It needs a chart", "It is off brand"], 0, "Split it or drop the weakest point."),
      q8("eng-p-q10", "hard", "What is a good way to handle a hostile question?", ["Repeat the concern and answer the part you can", "Defend your team at once", "End the talk", "Ignore the person"], 0, "A calm repeat lowers the tension.")
    ]
  },
  {
    id: "eng-writing",
    title: "Reports and summaries",
    level: "Intermediate",
    minutes: 11,
    intro: "A report answers a question for a reader who has little time. Start with the summary and the recommendation. Put the detail below. A summary keeps the numbers and cuts the story.",
    points: ["The summary must stand alone.", "One recommendation per report.", "A number needs a unit and a source."],
    code: "Summary: Onboarding drops 30% at step 3.\nRecommendation: merge steps 3 and 4 this quarter.\nImpact: about 400 more active users a month.",
    questions: [
      q8("eng-w-q1", "easy", "Where does the summary go?", ["At the top", "At the end", "In an appendix", "In the subject only"], 0, "A busy reader stops early."),
      q8("eng-w-q2", "easy", "How many main recommendations should a short report have?", ["One", "Three", "Five", "As many as possible"], 0, "One clear ask is easy to decide."),
      q8("eng-w-q3", "easy", "What does a summary keep?", ["The key numbers and the point", "Every example", "The full method", "The raw data"], 0, "Detail belongs in the body."),
      q8("eng-w-q4", "medium", "What does a number need?", ["A unit and a source", "A colour", "A long note", "A chart"], 0, "A number without a unit is unclear."),
      q8("eng-w-q5", "medium", "What is an executive summary for?", ["A reader who will not read the full report", "The author only", "The appendix", "A new project"], 0, "It must stand alone."),
      q8("eng-w-q6", "medium", "How do you show an estimate?", ["Give the range and the assumption", "Give one exact number", "Hide the method", "Round up"], 0, "The range shows the uncertainty."),
      q8("eng-w-q7", "hard", "What does a good comparison table do?", ["Puts the same measures in the same order", "Uses many colours", "Hides the worst option", "Sorts by name"], 0, "The reader can compare across rows."),
      q8("eng-w-q8", "hard", "Why separate facts from opinion?", ["The reader can judge each one", "It is shorter", "It needs no data", "It avoids a summary"], 0, "A clear label builds trust."),
      q8("eng-w-q9", "hard", "What belongs in an appendix?", ["Detail that supports the main text", "The recommendation", "The summary", "The ask"], 0, "The main text stays short."),
      q8("eng-w-q10", "hard", "How do you make a long document easy to scan?", ["Headings, short paragraphs and a summary", "One long paragraph", "A large font only", "More charts"], 0, "Structure lets the reader choose the depth.")
    ]
  },
  {
    id: "eng-interview",
    title: "Interviews and self-introduction",
    level: "Advanced",
    minutes: 11,
    intro: "An answer needs a situation, an action and a result. Keep the story short and name your own part. A clear two-minute introduction covers what you do, a proof point and what you want next.",
    points: ["Use the STAR shape: situation, task, action, result.", 'Name your own action, not only "we".', "End with a result that has a number or a change."],
    code: "S: checkout was slow.\nT: I owned the load time.\nA: I cut image weight and split bundles.\nR: load time fell from 4.2 s to 1.8 s.",
    questions: [
      q8("eng-i-q1", "easy", "What does STAR stand for?", ["Situation, task, action, result", "Story, talk, answer, review", "Skill, test, action, result", "Start, task, ask, reply"], 0, "The shape keeps an answer short."),
      q8("eng-i-q2", "easy", "How long should an introduction be?", ["About two minutes", "Ten minutes", "Ten seconds", "As long as possible"], 0, "Short and specific holds attention."),
      q8("eng-i-q3", "easy", "What makes a result strong?", ["A number or a visible change", "A long list of tasks", "A team name", "A promise"], 0, "Proof is easy to remember."),
      q8("eng-i-q4", "medium", "Why name your own action?", ["The interviewer learns what you can do", "It sounds modest", "It is shorter", "It hides the team"], 0, 'A shared "we" hides your part.'),
      q8("eng-i-q5", "medium", "How do you answer a weakness question?", ["Name a real one and the fix you use", "Say you have none", "Name a fake weakness", "Change the topic"], 0, "A real weakness and a fix shows judgement."),
      q8("eng-i-q6", "medium", "What should you ask at the end?", ["One question about the work and the team", "About the salary only", "Nothing", "About the holiday list"], 0, "A real question shows interest."),
      q8("eng-i-q7", "hard", 'How do you handle "tell me about a failure"?', ["Own it, name the lesson and the change", "Blame the team", "Say you never failed", "Tell a long story"], 0, "The lesson matters more than the failure."),
      q8("eng-i-q8", "hard", "Why prepare three stories instead of ten?", ["You can reuse a story for several questions", "Ten is too many to write", "The interviewer asks three", "Stories are short"], 0, "A few strong stories cover most questions."),
      q8("eng-i-q9", "hard", "What does a good question about the role reveal?", ["That you understand the work", "That you want a raise", "That you read the site", "That you are nervous"], 0, "It shows real interest in the job."),
      q8("eng-i-q10", "hard", "How do you close an interview well?", ["Restate your fit and thank the person by name", "Ask for a decision now", "List every skill", "Leave at once"], 0, "A short clear close is easy to recall.")
    ]
  },
  {
    id: "eng-listening",
    title: "Listening and note-taking",
    level: "Advanced",
    minutes: 10,
    intro: "Good listening is active. Note the decision, the owner and the date, not every word. Repeat a key point back to check it. Ask a short question when the meaning is not clear.",
    points: ["Write actions with a name and a date.", "Repeat the key point in your own words.", "A short question is better than a wrong assumption."],
    code: "Decision: move the release.\nOwner: Priya.\nDate: 12 March.\nOpen: QA capacity.",
    questions: [
      q8("eng-l-q1", "easy", "What should you write in a meeting note?", ["Actions, owners and dates", "Every word", "Only the jokes", "The room number"], 0, "The note must help the next step."),
      q8("eng-l-q2", "easy", "What does active listening include?", ["Repeating the key point to check it", "Checking your phone", "Planning your reply", "Changing the topic"], 0, "A check catches a misread early."),
      q8("eng-l-q3", "easy", "What is a good question when a point is unclear?", ["A short, specific question", "A long story", "A change of topic", "Silence"], 0, "A short question is easy to answer."),
      q8("eng-l-q4", "medium", "Why write the decision, not the debate?", ["The decision is what people act on", "It is shorter", "The debate is secret", "It avoids names"], 0, "The reason can go in one line."),
      q8("eng-l-q5", "medium", 'What does "let me check I understood" do?', ["It confirms the meaning", "It ends the meeting", "It changes the topic", "It hides a mistake"], 0, "A check protects both sides."),
      q8("eng-l-q6", "medium", "What does an accent make harder?", ["Some sounds and stress", "The grammar", "The vocabulary only", "The meaning of every word"], 0, "Ask for a repeat without shame."),
      q8("eng-l-q7", "hard", "Why note the open question separately?", ["The team can follow up on it", "It fills the page", "It hides the actions", "It needs no owner"], 0, "An open item is easy to lose."),
      q8("eng-l-q8", "hard", "What does summarising at the end prevent?", ["A different memory of the decision", "A long meeting", "A new agenda", "A written note"], 0, "One shared version is recorded."),
      q8("eng-l-q9", "hard", "How do you take notes in a fast call?", ["Use short keywords and symbols", "Write full sentences", "Record every word", "Stop taking notes"], 0, "Keywords are fast and clear enough."),
      q8("eng-l-q10", "hard", "Why send the note to the group?", ["People can correct it early", "It looks professional", "It replaces the meeting", "It hides the actions"], 0, "A quick correction saves a rework.")
    ]
  },
  {
    id: "eng-advanced",
    title: "Persuasion and negotiation",
    level: "Advanced",
    minutes: 12,
    intro: "Persuasion starts with the interest of the other side, not yours. A negotiation needs a clear target, a walk-away point and a reason. Ask for the reason behind a position before you trade.",
    points: ["Name the shared goal first.", "Separate the person from the problem.", "Trade a low-cost item for a high-value one."],
    code: "Their goal: ship in March.\nOur goal: keep quality.\nTrade: one feature slips, the date holds.",
    questions: [
      q8("eng-a-q1", "easy", "What should a persuasive message start with?", ["The interest of the reader", "Your need", "A long history", "A warning"], 0, "The reader must see the value."),
      q8("eng-a-q2", "easy", "What is a walk-away point?", ["The limit you will not cross", "The first offer", "A discount", "The final price"], 0, "Know it before the talk."),
      q8("eng-a-q3", "easy", "What does a shared goal do?", ["Makes the talk a joint problem", "Hides the conflict", "Delays the decision", "Sets the price"], 0, "Both sides work on one problem."),
      q8("eng-a-q4", "medium", 'Why ask "what is behind that number"?', ["You learn the real interest", "You show you are tough", "You delay the answer", "You set the price"], 0, "The interest opens a trade."),
      q8("eng-a-q5", "medium", "What does a trade need?", ["A low-cost item for a high-value one", "A discount", "A threat", "A long list"], 0, "Both sides gain from the swap."),
      q8("eng-a-q6", "medium", "What is a good way to handle a hard no?", ["Ask what would make it a yes", "Repeat the request", "Walk out", "Raise your voice"], 0, "The question finds the real limit."),
      q8("eng-a-q7", "hard", "Why separate the person from the problem?", ["The talk stays about the issue", "It hides the cost", "It ends the talk", "It sets the price"], 0, "A direct issue is easier to solve."),
      q8("eng-a-q8", "hard", "What does an anchor do in a negotiation?", ["Sets the first reference point", "Ends the talk", "Hides the target", "Adds a discount"], 0, "The first number shapes the range."),
      q8("eng-a-q9", "hard", "What is a BATNA?", ["Your best option if the talk fails", "The final offer", "A discount", "A contract term"], 0, "A strong alternative gives you room."),
      q8("eng-a-q10", "hard", "Why write the agreement down at once?", ["Both sides keep the same version", "It looks formal", "It ends the talk", "It hides a term"], 0, "A clear record prevents a later dispute.")
    ]
  }
];

// server/content/tracks/extra.js
var extra_exports = {};
__export(extra_exports, {
  default: () => extra_default,
  dsa: () => dsa,
  genai: () => genai,
  linux: () => linux,
  web: () => web
});
var q9 = (id, difficulty, text, options, answer, explanation) => ({ id, difficulty, text, options, answer, explanation });
var dsa = {
  id: "dsa-bit",
  title: "Bit manipulation",
  level: "Advanced",
  minutes: 14,
  intro: "Bit operations work on the binary form of a number. They are fast and use little memory. Common uses are flags, counting bits, and finding the single value that appears once.",
  points: [
    "x & (x - 1) clears the lowest set bit.",
    "x ^ x is 0, so XOR cancels equal pairs.",
    "x & 1 tells you if x is odd."
  ],
  code: "def ones(n):\n    count = 0\n    while n:\n        n &= n - 1\n        count += 1\n    return count",
  questions: [
    q9("dsa-bit-q1", "easy", "What does x & 1 return for an odd number?", ["1", "0", "x", "-1"], 0, "The lowest bit is set on odd numbers."),
    q9("dsa-bit-q2", "easy", "What does x ^ x give?", ["0", "x", "1", "-x"], 0, "Equal bits cancel in XOR."),
    q9("dsa-bit-q3", "easy", "What does a left shift by 1 do?", ["Doubles the number", "Halves the number", "Adds one", "Flips the sign"], 0, "Each shift left multiplies by two."),
    q9("dsa-bit-q4", "medium", "What does x & (x - 1) do?", ["Clears the lowest set bit", "Sets the lowest bit", "Counts the bits", "Doubles the number"], 0, "Subtraction turns the low bit into a borrow."),
    q9("dsa-bit-q5", "medium", "How do you find the value that appears once when all others appear twice?", ["XOR all values", "Sum all values", "Sort and take the last", "Use a hash of squares"], 0, "Pairs cancel and the single value stays."),
    q9("dsa-bit-q6", "medium", "What is the time cost of x & (x - 1) in a loop that counts bits?", ["O(number of set bits)", "O(n\xB2)", "O(log n) always", "O(32) for all inputs"], 0, "Each step removes one set bit."),
    q9("dsa-bit-q7", "medium", "What does a right shift by 1 do to a positive integer?", ["Halves it, rounding down", "Doubles it", "Reverses its bits", "Adds one"], 0, "Bits move one place to the right."),
    q9("dsa-bit-q8", "hard", "How do you test if a number is a power of two?", ["n > 0 and n & (n - 1) == 0", "n % 3 == 0", "n & 1 == 0", "n ^ 2 == 0"], 0, "A power of two has exactly one set bit."),
    q9("dsa-bit-q9", "hard", "What does the XOR of 5 (101) and 3 (011) give?", ["6 (110)", "8 (1000)", "2 (010)", "1 (001)"], 0, "Bits that differ become 1."),
    q9("dsa-bit-q10", "hard", "Why do flags use bits instead of booleans in tight storage?", ["Many flags share one integer", "Bits are easier to read", "Booleans cannot be false", "Integers are always smaller"], 0, "One integer holds up to 32 or 64 flags.")
  ]
};
var web = {
  id: "web-deploy",
  title: "Build, deploy and environments",
  level: "Advanced",
  minutes: 15,
  intro: "A build turns source files into files a browser can serve. Deploy puts those files on a host. Environments keep development, staging and production apart so a test change never reaches real users.",
  points: [
    "Build output is static and can be cached for a long time.",
    "Environment variables hold secrets and per-environment settings.",
    "A health check tells the host when the app is ready."
  ],
  code: "npm run build\n# upload dist/ to the host\n# set API_URL in the host environment",
  questions: [
    q9("web-d-q1", "easy", "What does a build step do?", ["Turns source files into files the browser can run", "Starts a database", "Writes tests", "Deploys to production"], 0, "Bundling and minifying happen here."),
    q9("web-d-q2", "easy", "What is an environment?", ["A separate setup such as development or production", "A CSS file", "A browser tab", "A package manager"], 0, "Each environment has its own config and data."),
    q9("web-d-q3", "easy", "Where should an API key for a backend live?", ["In a server environment variable", "In the HTML", "In a public JS file", "In the URL"], 0, "The server keeps secrets out of the browser."),
    q9("web-d-q4", "medium", "Why put a hash in built file names?", ["So caches update when the file changes", "To hide the file", "To make files smaller", "To avoid HTTPS"], 0, "A new name forces a fresh download."),
    q9("web-d-q5", "medium", "What does a health check endpoint return?", ["A small status that says the app is up", "The full database", "The source code", "A user token"], 0, "Hosts poll it to route traffic."),
    q9("web-d-q6", "medium", "What is the purpose of a staging environment?", ["To test a release before production", "To store backups", "To serve static images", "To replace development"], 0, "It mirrors production with test data."),
    q9("web-d-q7", "medium", "Why must the API URL come from config, not code?", ["The same build runs in more than one environment", "Config is faster", "Code cannot hold strings", "URLs change every hour"], 0, "One build serves dev, staging and production."),
    q9("web-d-q8", "hard", "What does a rollback do?", ["Returns the app to the last good release", "Deletes the database", "Rebuilds from scratch", "Runs the tests again"], 0, "The previous version is served again."),
    q9("web-d-q9", "hard", "Why serve static assets from a CDN?", ["Users get files from a nearby server", "It changes the file content", "It removes the build step", "It writes the API"], 0, "Distance and cache hits both drop load time."),
    q9("web-d-q10", "hard", "What does a smoke test after deploy check?", ["That the main paths still work", "That every unit test passes", "That the code is pretty", "That git is clean"], 0, "It catches a broken release fast.")
  ]
};
var genai = {
  id: "genai-tuning",
  title: "Prompting, RAG or fine-tuning",
  level: "Advanced",
  minutes: 15,
  intro: "A prompt is the cheapest fix. Retrieval adds your own documents to the prompt at request time. Fine-tuning changes the model weights with your examples. Pick the smallest tool that solves the problem.",
  points: [
    "Use a prompt first for tone and format.",
    "Use RAG when the answer lives in your documents and changes.",
    "Use fine-tuning for a fixed style or a narrow task with many examples."
  ],
  code: "chunks = search(question, top_k=4)\nprompt = build_prompt(question, chunks)\nanswer = model(prompt)",
  questions: [
    q9("gen-t-q1", "easy", "What is the cheapest way to change model output?", ["A clear prompt", "Fine-tuning", "A new model", "More GPUs"], 0, "Prompt changes need no training."),
    q9("gen-t-q2", "easy", "What does RAG add to a prompt?", ["Text from your own documents", "New model weights", "A database schema", "A user token"], 0, "Retrieved chunks give the model facts."),
    q9("gen-t-q3", "easy", "What does fine-tuning change?", ["The model weights", "The prompt only", "The database", "The UI"], 0, "Training updates the parameters."),
    q9("gen-t-q4", "medium", "When is RAG the best choice?", ["The facts are in your documents and change often", "You want a new writing style", "The model is too small", "You have no documents"], 0, "Fresh facts come from retrieval, not weights."),
    q9("gen-t-q5", "medium", "When is fine-tuning the best choice?", ["A fixed style or narrow task with many examples", "Fast-changing facts", "A one-off question", "You need a cheaper GPU"], 0, "Repeated patterns are learned from examples."),
    q9("gen-t-q6", "medium", "What is a chunk in RAG?", ["A small passage kept in the index", "A model layer", "A user message", "A token limit"], 0, "Small passages match questions better."),
    q9("gen-t-q7", "medium", "Why show sources in a RAG answer?", ["Users can check the claim", "It makes the answer longer", "It hides errors", "It trains the model"], 0, "A citation lets the reader verify the fact."),
    q9("gen-t-q8", "hard", "What is a common failure of RAG?", ["Retrieval returns passages that do not answer the question", "The model cannot read English", "The prompt is too short", "The index is too small"], 0, "Bad retrieval gives bad context."),
    q9("gen-t-q9", "hard", "What does a hallucination look like in a RAG system?", ["A confident answer that the sources do not support", "A slow response", "A missing source link", "A short answer"], 0, "The model fills gaps instead of saying it does not know."),
    q9("gen-t-q10", "hard", "Why measure before you fine-tune?", ["To prove the prompt and RAG options are not enough", "To save disk space", "To pick a colour", "To avoid tests"], 0, "Each step costs more than the one before.")
  ]
};
var linux = {
  id: "linux-containers",
  title: "Containers and deployment",
  level: "Advanced",
  minutes: 15,
  intro: "A container packs an app and its dependencies into one image. The image runs the same on a laptop and a server. Use one process per container and keep secrets out of the image.",
  points: [
    "A Dockerfile defines the image in layers.",
    "Volumes keep data after the container stops.",
    "Never copy a .env file with secrets into an image."
  ],
  code: 'FROM node:20-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nCMD ["node", "server.js"]',
  questions: [
    q9("lin-c-q1", "easy", "What is a container image?", ["A packaged app and its dependencies", "A running process", "A text editor", "A network card"], 0, "The image is the template for containers."),
    q9("lin-c-q2", "easy", "What does a Dockerfile do?", ["Describes how to build an image", "Starts a browser", "Edits the kernel", "Runs tests only"], 0, "Each line adds a layer."),
    q9("lin-c-q3", "easy", "What keeps container data after it stops?", ["A volume", "A layer", "A port", "A shell"], 0, "Volumes live outside the container."),
    q9("lin-c-q4", "medium", "Why copy package files before the source code?", ["So the dependency layer is cached", "To make the image larger", "To hide the source", "To avoid a build"], 0, "A cached layer skips a slow install."),
    q9("lin-c-q5", "medium", "Why use a small base image such as alpine?", ["Smaller image and fewer packages to attack", "It runs faster code", "It has no shell", "It skips the network"], 0, "Fewer files mean less size and risk."),
    q9("lin-c-q6", "medium", "What does a port mapping do?", ["Sends host traffic to a container port", "Opens a firewall only", "Copies files", "Creates a user"], 0, "The host port forwards to the container."),
    q9("lin-c-q7", "medium", "Why should secrets not be in the image?", ["Anyone with the image can read them", "They slow the build", "They break the shell", "They are too long"], 0, "Image layers are easy to inspect."),
    q9("lin-c-q8", "hard", "What is the risk of running as root in a container?", ["A breakout gets more power on the host", "The app runs slower", "The image cannot start", "Ports stop working"], 0, "A non-root user limits the damage."),
    q9("lin-c-q9", "hard", "What does a multi-stage build do?", ["Builds in one stage and copies only the output", "Runs two containers", "Uses two hosts", "Skips the tests"], 0, "The final image stays small."),
    q9("lin-c-q10", "hard", "Why should a container handle SIGTERM?", ["To stop cleanly before the host kills it", "To restart itself", "To ignore logs", "To open a port"], 0, "A clean stop closes connections and files.")
  ]
};
var extra_default = { dsa, web, genai, linux };

// server/content/curriculum.js
var track = (title, lessons) => ({ title, lessons });
var withExtra = (key, lessons) => extra_exports[key] ? [...lessons, extra_exports[key]] : lessons;
var tracks = {
  python: track("Python", withExtra("python", python_default)),
  js: track("JavaScript", withExtra("js", js_default)),
  dsa: track("Data Structures & Algorithms", withExtra("dsa", dsa_default)),
  ml: track("Machine Learning", withExtra("ml", ml_default)),
  web: track("Web Development", withExtra("web", web_default)),
  genai: track("Generative AI & Prompting", withExtra("genai", genai_default)),
  linux: track("Linux", withExtra("linux", linux_default)),
  english: track("Business English", withExtra("english", english_default))
};
var courseTrack = {
  python: "python",
  js: "js",
  ts: "js",
  dsa: "dsa",
  web: "web",
  git: "web",
  linux: "linux",
  docker: "linux",
  cloud: "linux",
  cyber: "web",
  ml: "ml",
  genai: "genai",
  sysdesign: "dsa",
  english: "english",
  speaking: "english",
  email: "english",
  interview: "english",
  spanish: "english",
  japanese: "english",
  aptitude: "dsa",
  logic: "dsa",
  finance: "english",
  uiux: "web"
};
function lessonsFor(courseId) {
  const key = courseTrack[courseId] || "python";
  return tracks[key].lessons;
}
function findLesson(courseId, lessonId) {
  return lessonsFor(courseId).find((l) => l.id === lessonId) || null;
}
var all2 = Object.values(tracks).flatMap((t) => t.lessons.flatMap((l) => l.questions));
var questionCount = all2.length;
var assessmentPools = {
  detection: () => all2.filter((x) => x.difficulty !== "hard"),
  confirmation: () => all2,
  reign: () => all2.filter((x) => x.difficulty === "hard" || x.difficulty === "medium"),
  module: () => all2
};
function pickQuestions(kind, count) {
  const pool = (assessmentPools[kind] || assessmentPools.detection)();
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const picked = shuffled.slice(0, Math.min(count, shuffled.length));
  return picked.map((item) => {
    const order = item.options.map((_, i) => i).sort(() => Math.random() - 0.5);
    return {
      id: item.id,
      text: item.text,
      difficulty: item.difficulty,
      options: order.map((i) => item.options[i]),
      answer: order.indexOf(item.answer),
      explanation: item.explanation
    };
  });
}

// worker/tracing.js
var PARAMS = { pInit: 0.35, pLearn: 0.18, pSlip: 0.08, pGuess: 0.22 };
async function masteryOf(userId, skill) {
  const row = await one("SELECT value FROM mastery WHERE user_id = ? AND skill = ?", userId, skill);
  return row ? row.value : PARAMS.pInit;
}
async function updateMastery(userId, skill, correct) {
  const { pLearn, pSlip, pGuess } = PARAMS;
  const pL = await masteryOf(userId, skill);
  const post = correct ? pL * (1 - pSlip) / (pL * (1 - pSlip) + (1 - pL) * pGuess) : pL * pSlip / (pL * pSlip + (1 - pL) * (1 - pGuess));
  const next = Math.min(0.995, post + (1 - post) * pLearn);
  await run(
    `INSERT INTO mastery (user_id, skill, value, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(user_id, skill) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    userId,
    skill,
    next,
    now()
  );
  return next;
}
function confidenceScore(confidence, seconds, expected) {
  const reported = { 1: 0.1, 2: 0.3, 3: 0.5, 4: 0.72, 5: 0.92 }[confidence] ?? 0.5;
  const ratio = expected > 0 ? seconds / expected : 1;
  const speed = ratio <= 0.8 ? 1 : ratio <= 1.4 ? 0.8 : ratio <= 2 ? 0.55 : 0.3;
  return Math.max(0, Math.min(1, reported * 0.75 + speed * 0.25));
}
function zoneFor(correct, confidence) {
  if (correct) return confidence >= 0.6 ? "mastery" : "impostor";
  return confidence >= 0.6 ? "blindspot" : "discovery";
}
function expectedSeconds(difficulty) {
  return difficulty === "easy" ? 22 : difficulty === "medium" ? 42 : 78;
}
function classFromZones(zones) {
  const entries = Object.entries(zones);
  if (!entries.length) return "discovery";
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}
function levelFromXp(xp) {
  return Math.max(1, Math.floor(xp / 600) + 1);
}

// worker/seed.js
var seeded = null;
function seedDemo() {
  if (!seeded) {
    seeded = runSeed().catch((err) => {
      seeded = null;
      throw err;
    });
  }
  return seeded;
}
async function runSeed() {
  const email = "sufiya@metatutor.ai";
  if (await one("SELECT id FROM users WHERE email = ?", email)) return;
  const { hash, salt } = await hashPassword("metatutor");
  const info = await run(
    "INSERT INTO users (name, email, pass_hash, salt, class_key, xp, level, created_at) VALUES (?,?,?,?,?,?,?,?)",
    "Sufiya Tabasum",
    email,
    hash,
    salt,
    "impostor",
    7480,
    13,
    new Date(Date.now() - 1e3 * 60 * 60 * 24 * 40).toISOString()
  );
  const userId = Number(info.lastInsertRowid);
  const lessons = lessonsFor("python");
  const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const first = lessons.slice(0, 3);
  for (let li = 0; li < first.length; li += 1) {
    const lesson = first[li];
    const qs = lesson.questions;
    for (let qi = 0; qi < qs.length; qi += 1) {
      const q10 = qs[qi];
      const correct = qi !== 3;
      const confidence = qi === 0 ? 3 : qi === 1 ? 4 : 5;
      await run(
        "INSERT INTO answers (user_id, course_id, lesson_id, question_id, choice, correct, confidence, seconds, zone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        userId,
        "python",
        lesson.id,
        q10.id,
        correct ? q10.answer : (q10.answer + 1) % 4,
        correct ? 1 : 0,
        confidence,
        correct ? 26 + qi * 6 : 70,
        correct ? confidence >= 4 ? "mastery" : "impostor" : "blindspot",
        daysAgo(12 - li * 3 - qi)
      );
    }
    await run(
      "INSERT INTO lesson_progress (user_id, course_id, lesson_id, done, best_score, attempts, seconds, updated_at) VALUES (?,?,?,?,?,?,?,?)",
      userId,
      "python",
      lesson.id,
      li < 2 ? 1 : 0,
      li < 2 ? 100 : 50,
      1,
      480,
      daysAgo(10 - li)
    );
    await run(
      `INSERT INTO mastery (user_id, skill, value, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, skill) DO UPDATE SET value = excluded.value`,
      userId,
      `python:${lesson.id}`,
      Math.min(0.92, PARAMS.pInit + 0.18 * (3 - li)),
      now()
    );
  }
  await run(
    "INSERT INTO attempts (user_id, kind, title, score, total, confidence, zone, strikes, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    userId,
    "detection",
    "Class Detection",
    7,
    8,
    58,
    "impostor",
    0,
    daysAgo(6)
  );
  await run(
    "INSERT INTO attempts (user_id, kind, title, score, total, confidence, zone, strikes, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    userId,
    "confirmation",
    "Class Confirmation",
    6,
    8,
    52,
    "impostor",
    1,
    daysAgo(5)
  );
  await run(
    "INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)",
    userId,
    "quiz",
    "Class Confirmation submitted",
    "75% \xB7 impostor class",
    "#8b5cf6",
    daysAgo(5)
  );
  await run(
    "INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)",
    userId,
    "lesson",
    "Completed Lists and list comprehensions",
    "100% \xB7 python",
    "#7c5cfc",
    daysAgo(4)
  );
  await run(
    "INSERT INTO notes (user_id, lesson_id, course_id, body, updated_at) VALUES (?,?,?,?,?)",
    userId,
    "py-lists",
    "python",
    "A comprehension builds a new list. The filter runs before the output expression.",
    daysAgo(4)
  );
}

// src/data/mock.js
var classes = {
  mastery: {
    key: "mastery",
    name: "Mastery",
    color: "#7c5cfc",
    tagline: "You know it. And you know that you know it.",
    description: "Your answers are correct and your confidence matches. You are ready to compress the basics and move straight into depth, edge cases and real architecture.",
    approach: "ASCEND",
    approachTag: "Compress & extend",
    stats: { accuracy: 92, confidence: 88, time: "0.71\xD7", streak: 12 }
  },
  impostor: {
    key: "impostor",
    name: "Impostor",
    color: "#3b82f6",
    tagline: "You are right far more often than you believe.",
    description: "Your answers are correct, but you answer slowly and second-guess. We will show you the evidence of your own competence until your confidence catches up.",
    approach: "ANCHOR",
    approachTag: "Proof of competence",
    stats: { accuracy: 84, confidence: 46, time: "1.42\xD7", streak: 5 }
  },
  blindspot: {
    key: "blindspot",
    name: "Blind Spot",
    color: "#f97316",
    tagline: "Confident \u2014 and confidently wrong in places.",
    description: "Some wrong answers came fast and sure. That is a misconception, not a gap. We will name it, break it, and rebuild the correct model.",
    approach: "PRISM",
    approachTag: "Confront & rebuild",
    stats: { accuracy: 61, confidence: 82, time: "0.83\xD7", streak: 8 }
  },
  discovery: {
    key: "discovery",
    name: "Discovery",
    color: "#22c55e",
    tagline: "Still exploring. The foundations come first.",
    description: "Your answers are slower and less certain \u2014 you are mapping new ground. We will start from the root prerequisites with analogies, small steps and visual models.",
    approach: "LANTERN",
    approachTag: "Illuminate from the ground up",
    stats: { accuracy: 54, confidence: 38, time: "1.61\xD7", streak: 3 }
  }
};
var classList = Object.values(classes);
var courses = [
  { id: "python", title: "Python", category: "programming", icon: "Code2", level: "Beginner \u2192 Expert", modules: 12, progress: 68, accent: "#4f46e5", desc: "From syntax to metaprogramming, async and performance internals.", learners: "24.8k", rating: 4.9 },
  { id: "js", title: "JavaScript", category: "programming", icon: "Braces", level: "Beginner \u2192 Expert", modules: 14, progress: 42, accent: "#eab308", desc: "The language of the web: closures, event loop, async patterns.", learners: "31.2k", rating: 4.8 },
  { id: "ts", title: "TypeScript", category: "programming", icon: "FileCode2", level: "Intermediate", modules: 9, progress: 22, accent: "#2563eb", desc: "Type systems, generics and safe large-scale refactors.", learners: "12.4k", rating: 4.9 },
  { id: "dsa", title: "Data Structures & Algorithms", category: "technical", icon: "Network", level: "All levels", modules: 18, progress: 35, accent: "#8b5cf6", desc: "Patterns, complexity and the interview-standard toolkit.", learners: "43.1k", rating: 4.9 },
  { id: "web", title: "Web Development", category: "technical", icon: "Globe", level: "Beginner \u2192 Pro", modules: 11, progress: 0, accent: "#16a34a", desc: "HTML, CSS and React \u2014 build and ship real interfaces.", learners: "28.9k", rating: 4.7 },
  { id: "git", title: "Git & GitHub", category: "technical", icon: "GitBranch", level: "Beginner", modules: 6, progress: 80, accent: "#f97316", desc: "Branches, rebases, PR reviews and clean history.", learners: "19.6k", rating: 4.8 },
  { id: "linux", title: "Linux", category: "technical", icon: "Terminal", level: "Beginner", modules: 8, progress: 0, accent: "#64748b", desc: "Shell, permissions, processes and the systems mindset.", learners: "15.2k", rating: 4.6 },
  { id: "docker", title: "Docker & Kubernetes", category: "technical", icon: "Boxes", level: "Intermediate", modules: 10, progress: 0, accent: "#2563eb", desc: "Images, volumes, deployments and cluster operations.", learners: "9.8k", rating: 4.7 },
  { id: "cloud", title: "Cloud Fundamentals", category: "technical", icon: "Cloud", level: "Beginner", modules: 9, progress: 0, accent: "#0ea5e9", desc: "AWS and Azure basics: compute, storage, IAM, cost.", learners: "14.1k", rating: 4.6 },
  { id: "cyber", title: "Cybersecurity", category: "technical", icon: "ShieldCheck", level: "Intermediate", modules: 12, progress: 0, accent: "#f97316", desc: "Threat models, web attacks, defence in depth.", learners: "11.3k", rating: 4.8 },
  { id: "ml", title: "Machine Learning", category: "technical", icon: "Brain", level: "Advanced", modules: 16, progress: 15, accent: "#3b82f6", desc: "Features, models, evaluation and practical pipelines.", learners: "22.7k", rating: 4.9 },
  { id: "genai", title: "Generative AI & Prompting", category: "technical", icon: "Sparkles", level: "All levels", modules: 7, progress: 30, accent: "#4f46e5", desc: "Prompt patterns, retrieval, evaluation and safety.", learners: "17.4k", rating: 4.8 },
  { id: "sysdesign", title: "System Design", category: "technical", icon: "Layers", level: "Advanced", modules: 11, progress: 0, accent: "#22c55e", desc: "Scale, caching, consistency and trade-offs.", learners: "8.6k", rating: 4.9 },
  { id: "english", title: "Business English", category: "communication", icon: "MessagesSquare", level: "Intermediate", modules: 9, progress: 55, accent: "#16a34a", desc: "Clear, confident writing and speaking at work.", learners: "18.2k", rating: 4.7 },
  { id: "speaking", title: "Public Speaking", category: "communication", icon: "Mic", level: "All levels", modules: 7, progress: 0, accent: "#8b5cf6", desc: "Structure, delivery and calm under pressure.", learners: "13.5k", rating: 4.8 },
  { id: "email", title: "Professional Email Writing", category: "communication", icon: "Mail", level: "Beginner", modules: 5, progress: 0, accent: "#4f46e5", desc: "Tone, brevity and structure that gets replies.", learners: "9.1k", rating: 4.6 },
  { id: "interview", title: "Interview Preparation", category: "communication", icon: "Briefcase", level: "All levels", modules: 8, progress: 0, accent: "#3b82f6", desc: "Stories, technical rounds and negotiation.", learners: "21.3k", rating: 4.9 },
  { id: "spanish", title: "Spanish", category: "languages", icon: "Languages", level: "A1 \u2192 B2", modules: 12, progress: 12, accent: "#22c55e", desc: "Everyday conversation, grammar and listening.", learners: "26.4k", rating: 4.7 },
  { id: "japanese", title: "Japanese", category: "languages", icon: "Languages", level: "N5 \u2192 N3", modules: 14, progress: 0, accent: "#f97316", desc: "Kana, kanji and polite conversation patterns.", learners: "16.8k", rating: 4.8 },
  { id: "aptitude", title: "Quantitative Aptitude", category: "essentials", icon: "Calculator", level: "All levels", modules: 10, progress: 47, accent: "#4f46e5", desc: "Speed, pattern recognition and timed drills.", learners: "30.2k", rating: 4.6 },
  { id: "logic", title: "Logical Reasoning", category: "essentials", icon: "Puzzle", level: "All levels", modules: 8, progress: 0, accent: "#16a34a", desc: "Deduction, sequences and argument analysis.", learners: "12.9k", rating: 4.5 },
  { id: "finance", title: "Financial Literacy", category: "essentials", icon: "Wallet", level: "Beginner", modules: 6, progress: 0, accent: "#7c5cfc", desc: "Budgeting, compounding and risk basics.", learners: "10.4k", rating: 4.6 },
  { id: "uiux", title: "UI/UX Design", category: "essentials", icon: "PenTool", level: "Beginner \u2192 Pro", modules: 10, progress: 0, accent: "#8b5cf6", desc: "Research, flows, systems and visual craft.", learners: "18.7k", rating: 4.8 }
];
var heatmap = Array.from({ length: 182 }, (_, i) => {
  const seed = Math.sin(i * 12.9898) * 43758.5453;
  const v = Math.abs(seed - Math.floor(seed));
  return v > 0.78 ? 4 : v > 0.58 ? 3 : v > 0.4 ? 2 : v > 0.24 ? 1 : 0;
});
var selectedCourses = [
  { ...courses[0] },
  { ...courses[3] },
  { ...courses[13] }
];

// worker/badges.js
var TIERS = {
  bronze: { label: "Bronze", color: "#c98a4b", order: 1 },
  silver: { label: "Silver", color: "#b9c6d8", order: 2 },
  gold: { label: "Gold", color: "#d97706", order: 3 },
  legend: { label: "Legend", color: "#8b5cf6", order: 4 }
};
async function lessonsForUser(userId, courseId) {
  const id = String(courseId || "");
  if (id.startsWith("up-")) {
    const row = await one("SELECT payload FROM custom_courses WHERE user_id = ? AND id = ?", userId, id);
    return row ? JSON.parse(row.payload) : [];
  }
  return lessonsFor(id);
}
async function userCourses(userId) {
  const rows = await all("SELECT id, title, payload, created_at FROM custom_courses WHERE user_id = ? ORDER BY id DESC", userId);
  const custom = rows.map((r) => ({
    id: r.id,
    title: r.title,
    desc: "Built from your own uploaded material.",
    category: "Uploaded",
    level: "Your material",
    modules: JSON.parse(r.payload).length,
    rating: "\u2014",
    learners: "you",
    accent: "#4f46e5",
    icon: "FileUp",
    iconName: "FileUp",
    track: "your material",
    custom: true,
    lessons: JSON.parse(r.payload)
  }));
  const catalog = courses.map((c) => ({ ...c, lessons: lessonsFor(c.id) }));
  return [...custom, ...catalog];
}
function progressOf(course, doneIds) {
  const lessons = course.lessons || [];
  if (!lessons.length) return 0;
  const finished = lessons.filter((l) => doneIds.has(l.id)).length;
  return Math.round(finished / lessons.length * 100);
}
async function metrics(userId) {
  const answers = await all("SELECT correct, confidence, seconds, zone, created_at FROM answers WHERE user_id = ?", userId);
  const attempts = await all("SELECT kind, score, total, confidence, created_at FROM attempts WHERE user_id = ?", userId);
  const doneRows = await all("SELECT lesson_id, best_score, attempts FROM lesson_progress WHERE user_id = ? AND done = 1", userId);
  const doneIds = new Set(doneRows.map((r) => r.lesson_id));
  const total = answers.length + attempts.reduce((s, a) => s + (a.total || 0), 0);
  const correct = answers.filter((a) => a.correct).length + attempts.reduce((s, a) => s + (a.score || 0), 0);
  const confSum = answers.reduce((s, a) => s + a.confidence * 20, 0) + attempts.reduce((s, a) => s + (a.confidence || 0) * (a.total || 0), 0);
  const accuracy = total ? Math.round(correct / total * 100) : 0;
  const confidence = total ? Math.round(confSum / total) : 0;
  const courses2 = await userCourses(userId);
  const perCourse = courses2.map((c) => ({
    id: c.id,
    title: c.title,
    category: c.category,
    pct: progressOf(c, doneIds),
    done: (c.lessons || []).filter((l) => doneIds.has(l.id)).length
  }));
  const categories = new Set(perCourse.filter((c) => c.done > 0).map((c) => c.category));
  const fixed = (await one(
    `SELECT COUNT(*) n FROM answers a WHERE a.user_id = ? AND a.correct = 1
       AND EXISTS (SELECT 1 FROM answers b WHERE b.user_id = a.user_id AND b.question_id = a.question_id AND b.correct = 0 AND b.id < a.id)`,
    userId
  )).n;
  const reign = (await one(
    "SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND kind = 'reign' AND total > 0 AND CAST(score AS REAL) / total >= 0.6",
    userId
  )).n;
  const uploads = (await one("SELECT COUNT(*) n FROM uploads WHERE user_id = ?", userId)).n;
  const notes = (await one("SELECT COUNT(*) n FROM notes WHERE user_id = ? AND length(trim(body)) > 0", userId)).n;
  const fast = (await one("SELECT COUNT(*) n FROM answers WHERE user_id = ? AND correct = 1 AND seconds <= 12", userId)).n;
  const night = (await one("SELECT COUNT(*) n FROM answers WHERE user_id = ? AND CAST(substr(created_at, 12, 2) AS INTEGER) >= 21", userId)).n;
  const early = (await one("SELECT COUNT(*) n FROM answers WHERE user_id = ? AND CAST(substr(created_at, 12, 2) AS INTEGER) < 7", userId)).n;
  const retries = (await one("SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ? AND attempts >= 2", userId)).n;
  const bestLesson = Math.max(0, ...doneRows.map((r) => r.best_score || 0));
  return {
    answers: answers.length,
    total,
    correct,
    accuracy,
    confidence,
    calibration: Math.abs(accuracy - confidence),
    quizzes: attempts.length,
    reign,
    lessonsDone: doneIds.size,
    bestLesson,
    fixed,
    fast,
    night,
    early,
    notes,
    uploads,
    retries,
    categories: [...categories],
    coursesDone: perCourse.filter((c) => c.pct >= 100).length,
    coursesQuarter: perCourse.filter((c) => c.pct >= 25).length,
    coursesStarted: perCourse.filter((c) => c.pct > 0).length,
    maxCourseDone: Math.max(0, ...perCourse.map((c) => c.done)),
    perCourse
  };
}
var pct = (value, target) => Math.max(0, Math.min(100, Math.round(value / target * 100)));
var badge = (id, name, desc, icon, tier, xp, earned, progress) => ({
  id,
  name,
  desc,
  icon,
  tier,
  xp,
  color: TIERS[tier].color,
  earned,
  progress: earned ? 100 : progress
});
function overallBadges(m, user, streak) {
  return [
    badge("first-spark", "First Spark", "Answer your first question", "Sparkles", "bronze", 50, m.answers > 0, pct(m.answers, 1)),
    badge("first-lesson", "First Lesson", "Finish one lesson", "Flag", "bronze", 80, m.lessonsDone >= 1, pct(m.lessonsDone, 1)),
    badge("five-lessons", "High Five", "Finish five lessons", "BookOpenCheck", "silver", 150, m.lessonsDone >= 5, pct(m.lessonsDone, 5)),
    badge("twenty-lessons", "Collector", "Finish twenty lessons", "Library", "gold", 400, m.lessonsDone >= 20, pct(m.lessonsDone, 20)),
    badge("fifty-lessons", "Scholar", "Finish fifty lessons", "Layers", "legend", 900, m.lessonsDone >= 50, pct(m.lessonsDone, 50)),
    badge("hundred-answers", "Century", "Answer 100 questions", "Target", "silver", 200, m.total >= 100, pct(m.total, 100)),
    badge("five-hundred-answers", "Deep Thinker", "Answer 500 questions", "Brain", "gold", 500, m.total >= 500, pct(m.total, 500)),
    badge("on-fire", "On Fire", "Keep a 7-day streak", "Flame", "silver", 150, streak >= 7, pct(streak, 7)),
    badge("unstoppable", "Unstoppable", "Reach a 30-day streak", "Rocket", "legend", 600, streak >= 30, pct(streak, 30)),
    badge("night-owl", "Night Owl", "Answer a question after 9 PM", "Moon", "bronze", 60, m.night > 0, pct(m.night, 1)),
    badge("early-bird", "Early Bird", "Answer a question before 7 AM", "Sunrise", "bronze", 60, m.early > 0, pct(m.early, 1)),
    badge("speed-demon", "Speed Demon", "10 correct answers in 12 seconds or less", "Zap", "silver", 200, m.fast >= 10, pct(m.fast, 10)),
    badge("myth-buster", "Myth Buster", "Fix 10 answers you got wrong before", "Bug", "silver", 220, m.fixed >= 10, pct(m.fixed, 10)),
    badge("second-wind", "Second Wind", "Retry a lesson to improve it", "Repeat2", "bronze", 90, m.retries >= 1, pct(m.retries, 1)),
    badge("perfectionist", "Perfectionist", "Score 100% on a lesson", "Star", "gold", 250, m.bestLesson === 100, pct(m.bestLesson, 100)),
    badge("polyglot", "Polyglot", "Study in 3 categories", "Globe", "silver", 180, m.categories.length >= 3, pct(m.categories.length, 3)),
    badge("all-rounder", "All Rounder", "Study in 5 categories", "Compass", "gold", 400, m.categories.length >= 5, pct(m.categories.length, 5)),
    badge("deep-diver", "Deep Diver", "Reach 25% in three courses", "Crosshair", "silver", 200, m.coursesQuarter >= 3, pct(m.coursesQuarter, 3)),
    badge("chapter-champion", "Chapter Champion", "Finish 10 lessons of one course", "Award", "gold", 350, m.maxCourseDone >= 10, pct(m.maxCourseDone, 10)),
    badge("module-conqueror", "Module Conqueror", "Finish every lesson of one course", "Trophy", "gold", 400, m.coursesDone > 0, pct(m.coursesDone, 1)),
    badge("clean-player", "Clean Player", "Finish 20 assessments", "ShieldCheck", "silver", 250, m.quizzes >= 20, pct(m.quizzes, 20)),
    badge("total-reign", "Total Reign", "Pass the Total Reign quiz", "Crown", "legend", 700, m.reign > 0, pct(m.reign, 1)),
    badge("level-10", "Level 10", "Reach level 10", "TrendingUp", "silver", 200, (user.level || 1) >= 10, pct(user.level || 1, 10)),
    badge("level-20", "Level 20", "Reach level 20", "Gem", "legend", 700, (user.level || 1) >= 20, pct(user.level || 1, 20)),
    badge("creator", "Creator", "Upload your own course material", "FileUp", "silver", 200, m.uploads > 0, pct(m.uploads, 1)),
    badge("note-taker", "Note Taker", "Write notes on five lessons", "StickyNote", "bronze", 90, m.notes >= 5, pct(m.notes, 5)),
    badge("guardian", "Guardian", "Reach the Mastery class", "Unlock", "gold", 400, user.class_key === "mastery" || user.classKey === "mastery", user.class_key === "mastery" || user.classKey === "mastery" ? 100 : 25),
    badge("explorers-lantern", "Explorer's Lantern", "Move up from the Discovery class", "Lamp", "bronze", 120, (user.class_key || user.classKey || "discovery") !== "discovery", (user.class_key || user.classKey || "discovery") !== "discovery" ? 100 : 0),
    badge("sharpshooter", "Sharpshooter", "Hold 90% accuracy after 50 answers", "Sword", "gold", 450, m.total >= 50 && m.accuracy >= 90, pct(m.accuracy, 90)),
    badge("know-thyself", "Know Thyself", "Keep confidence within 10 points of accuracy", "Gauge", "legend", 800, m.total >= 50 && m.calibration <= 10, m.total >= 50 ? pct(100 - m.calibration, 90) : pct(m.total, 50))
  ];
}
function courseBadges(course, doneIds, bestScores) {
  const lessons = course.lessons || [];
  const finished = lessons.filter((l) => doneIds.has(l.id)).length;
  const pctDone = lessons.length ? Math.round(finished / lessons.length * 100) : 0;
  const perfect = lessons.some((l) => (bestScores[l.id] || 0) === 100);
  return [
    { id: "first-step", name: "First Step", desc: "Finish one lesson in this course", icon: "Flag", color: "#4f46e5", tier: "bronze", xp: 50, earned: finished >= 1, progress: finished >= 1 ? 100 : 0 },
    { id: "quarter", name: "Quarter Mark", desc: "Finish 25% of this course", icon: "Route", color: "#3b82f6", tier: "bronze", xp: 80, earned: pctDone >= 25, progress: pct(pctDone, 25) },
    { id: "half-way", name: "Half Way", desc: "Finish half of the lessons", icon: "Compass", color: "#6366f1", tier: "silver", xp: 120, earned: pctDone >= 50, progress: pct(pctDone, 50) },
    { id: "final-stretch", name: "Final Stretch", desc: "Finish 75% of this course", icon: "TrendingUp", color: "#7c5cfc", tier: "silver", xp: 180, earned: pctDone >= 75, progress: pct(pctDone, 75) },
    { id: "course-complete", name: "Course Complete", desc: "Finish every lesson here", icon: "Trophy", color: "#d97706", tier: "gold", xp: 400, earned: pctDone >= 100, progress: pctDone },
    { id: "sharp-shooter", name: "Sharp Shooter", desc: "Score 100% on a lesson here", icon: "Star", color: "#16a34a", tier: "gold", xp: 200, earned: perfect, progress: perfect ? 100 : 0 }
  ];
}
async function earnedMap(userId) {
  const rows = await all("SELECT badge_id, created_at FROM earned_badges WHERE user_id = ?", userId);
  return new Map(rows.map((r) => [r.badge_id, r.created_at]));
}
function withEarned(list, map) {
  return list.map((b) => ({
    ...b,
    earned: map.has(b.id) || b.earned,
    earnedAt: map.get(b.id) || null,
    tierLabel: TIERS[b.tier]?.label || "Bronze"
  }));
}
async function syncBadges(userId, user, streak) {
  const m = await metrics(userId);
  const map = await earnedMap(userId);
  const list = overallBadges(m, user, streak);
  const fresh = [];
  for (const b of list) {
    if (!b.earned || map.has(b.id)) continue;
    await run("INSERT OR IGNORE INTO earned_badges (user_id, badge_id, created_at) VALUES (?,?,?)", userId, b.id, now());
    await run("UPDATE users SET xp = xp + ? WHERE id = ?", b.xp, userId);
    await addEvent(userId, "badge", `Badge unlocked \xB7 ${b.name}`, `${TIERS[b.tier]?.label || "Bronze"} \xB7 +${b.xp} XP`, b.color);
    fresh.push({ ...b, tierLabel: TIERS[b.tier]?.label || "Bronze", earnedAt: now() });
  }
  return { fresh, metrics: m };
}
async function recentUnlocks(userId, limit = 8) {
  const rows = await all("SELECT badge_id, created_at FROM earned_badges WHERE user_id = ? ORDER BY created_at DESC LIMIT ?", userId, limit);
  return rows.map((r) => ({ id: r.badge_id, earnedAt: r.created_at }));
}

// server/algorithms.js
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
var BKT_PARAMS = { pInit: 0.35, pLearn: 0.18, pSlip: 0.08, pGuess: 0.22 };
var ALGORITHMS = {
  mastery: {
    key: "bkt",
    name: "Bayesian Knowledge Tracing",
    short: "BKT",
    repo: "pyBKT",
    classKey: "mastery",
    idea: "Measures how likely you already know each topic, then compresses what you have mastered.",
    questionStyle: "challenge",
    questionLabel: "Challenge item",
    difficultyOrder: ["hard", "medium", "easy"],
    /** BKT: one Bayesian update per answer, then the learning transition. */
    update(p, correct) {
      const { pLearn, pSlip, pGuess } = BKT_PARAMS;
      const post = correct ? p * (1 - pSlip) / (p * (1 - pSlip) + (1 - p) * pGuess) : p * pSlip / (p * pSlip + (1 - p) * (1 - pGuess));
      return clamp(post + (1 - post) * pLearn, 0.01, 0.99);
    },
    /** Start from the deepest topic: skip what is already known. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(b.level) - rank(a.level));
    }
  },
  impostor: {
    key: "dkt",
    name: "Deep Knowledge Tracing",
    short: "DKT",
    repo: "pykt-toolkit",
    classKey: "impostor",
    idea: "Reads the whole answer sequence as one signal, so evidence of competence can raise your confidence.",
    questionStyle: "evidence",
    questionLabel: "Evidence item",
    difficultyOrder: ["easy", "medium", "hard"],
    /** DKT-like hidden state: a gate driven by correctness and reported confidence. */
    update(p, correct, confidence = 0.5) {
      const signal = correct ? 0.24 + 0.22 * confidence : -0.16 - 0.22 * confidence;
      return clamp(p + signal * (1 - p * 0.6), 0.02, 0.98);
    },
    /** Easy wins first, two items per topic, so proof arrives before doubt. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(a.level) - rank(b.level));
    }
  },
  blindspot: {
    key: "gkt",
    name: "Graph Knowledge Tracing",
    short: "GKT",
    repo: "pykt-toolkit",
    classKey: "blindspot",
    idea: "Links topics that share a concept. A confident wrong answer marks the whole linked group.",
    questionStyle: "misconception",
    questionLabel: "Misconception trap",
    difficultyOrder: ["medium", "hard", "easy"],
    /** GKT: a confident error drags the neighbours down; two correct in a row rebuild. */
    update(p, correct, confidence = 0.5) {
      if (correct) return clamp(p + (1 - p) * (0.14 + 0.1 * (1 - confidence)), 0.02, 0.98);
      return clamp(p * (0.5 - 0.18 * confidence), 0.02, 0.98);
    },
    /** Weak topics first, and a contrast item right after each one. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(a.level) - rank(b.level));
    }
  },
  discovery: {
    key: "dimkt",
    name: "Difficulty-aware Knowledge Tracing",
    short: "DIMKT",
    repo: "pykt-toolkit",
    classKey: "discovery",
    idea: "Weighs each question by its difficulty, so an easy correct answer counts as a real step forward.",
    questionStyle: "scaffold",
    questionLabel: "Guided item",
    difficultyOrder: ["easy", "easy", "medium", "hard"],
    /** DIMKT: gains shrink as difficulty rises. */
    update(p, correct, confidence = 0.5, difficulty = "easy") {
      const weight = difficulty === "easy" ? 1 : difficulty === "medium" ? 0.7 : 0.5;
      if (correct) return clamp(p + (1 - p) * 0.16 * weight, 0.02, 0.98);
      return clamp(p * (0.86 - 0.06 * confidence), 0.02, 0.98);
    },
    /** Prerequisite order: the authored order is the ladder. */
    order(lessons) {
      return [...lessons];
    }
  }
};
var rank = (level = "") => {
  const l = String(level).toLowerCase();
  if (l.includes("begin")) return 1;
  if (l.includes("inter")) return 2;
  return 3;
};
var algorithmFor = (classKey) => ALGORITHMS[classKey] || ALGORITHMS.discovery;
function buildPath({ algorithm, lessons, mastery = {}, done = {} }) {
  const ordered = algorithm.order(lessons);
  const scored = ordered.map((l) => {
    const known = done[l.id];
    const value = mastery[l.id] != null ? mastery[l.id] : BKT_PARAMS.pInit;
    return {
      id: l.id,
      title: l.title,
      minutes: l.minutes,
      level: l.level,
      questions: l.questions.length,
      mastery: Math.round(clamp(value, 0, 1) * 100),
      done: !!known?.done,
      weak: !known?.done && value < 0.45
    };
  });
  const current = scored.find((s) => !s.done) || scored[scored.length - 1];
  return scored.map((s, i) => ({
    ...s,
    state: s.done ? "done" : s.id === current?.id ? "current" : i > scored.findIndex((x) => x.id === current?.id) ? "later" : "ready"
  }));
}
function classPlan(classKey) {
  const a = algorithmFor(classKey);
  return {
    algorithm: a.key,
    model: a.name,
    short: a.short,
    repo: a.repo,
    classKey: a.classKey,
    idea: a.idea,
    questionStyle: a.questionStyle,
    questionLabel: a.questionLabel,
    difficultyOrder: a.difficultyOrder
  };
}

// server/content/glossary.js
var D = {
  /* --- Python / general programming --- */
  object: "A value in memory. It has a type and its own data. A variable name only points to it.",
  returns: "Gives back a value from a function or an operation. A function with no return statement gives back None.",
  objects: "Values in memory. Each has a type and its own data. A variable name only points to it.",
  type: "The kind of an object, such as int, str, list or bool. The type decides which operations are valid.",
  types: "The kinds of values in a language, such as int, str, list or bool. The type decides which operations are valid.",
  variable: "A name that points to an object. The name has no type; the object it points to does.",
  variables: "Names that point to objects. The name has no type; the object it points to does.",
  operator: "A symbol such as +, -, * or / that does a calculation or comparison on values.",
  operators: "Symbols such as +, -, * or / that do a calculation or comparison on values.",
  operation: "A single action on values, such as an addition or comparison. It returns a new value or object.",
  immutable: "Cannot be changed after it is created. Numbers, strings, booleans and tuples are immutable.",
  mutable: "Can be changed in place after it is created. Lists, dicts and sets are mutable.",
  string: "A sequence of characters, written inside quotes. Strings are immutable.",
  strings: "Sequences of characters, written inside quotes. Strings are immutable.",
  integer: "A whole number with no decimal part. In Python the type is int.",
  float: "A number with a decimal point, such as 3.5. In Python the division with / always returns a float.",
  boolean: 'A value that is either True or False. bool(0), bool("") and bool([]) are False.',
  booleans: 'Values that are either True or False. bool(0), bool("") and bool([]) are False.',
  list: "An ordered, mutable collection of items. You can add, remove or change items.",
  lists: "Ordered, mutable collections of items. You can add, remove or change items.",
  tuple: "An ordered, immutable collection of items. A tuple can be a dict key or a set item.",
  dict: "A mutable map from hashable keys to values. A lookup by key is O(1) on average.",
  dicts: "Mutable maps from hashable keys to values. A lookup by key is O(1) on average.",
  set: "An unordered collection of unique values. It removes duplicates and answers membership fast.",
  sets: "Unordered collections of unique values. They remove duplicates and answer membership fast.",
  comprehension: "A one-line way to build a new list, dict or set from an iterable, with an optional filter.",
  slice: "A part of a sequence, written s[a:b]. It includes index a and excludes index b.",
  slicing: "Cutting a part of a sequence with s[a:b]. It includes index a and excludes index b.",
  index: "The position of an item in a sequence. Counting starts at 0, and -1 means the last item.",
  iterator: "An object that gives one item at a time through next(). When it ends, it raises StopIteration.",
  iterable: "Any object a for loop can walk, such as a list, string, dict or file.",
  generator: "A function with yield. It produces values on demand, one at a time, and keeps its state.",
  generators: "Functions with yield. They produce values on demand, one at a time, and keep their state.",
  yield: "The keyword that pauses a generator, hands out one value and saves the function state for the next call.",
  decorator: "A function that takes another function and returns an improved version of it.",
  closure: "An inner function that keeps a reference to a name in the enclosing function, even after the outer call ends.",
  scope: "The part of a program where a name can be seen. Python looks names up in Local, Enclosing, Global, Built-in order.",
  lambda: "A small anonymous function written in one expression, such as lambda x: x * 2.",
  recursion: "A function that calls itself to solve a smaller part of the same problem.",
  exception: "An error object that a call raises when it cannot do its job. It can be caught with try and except.",
  exceptions: "Error objects that a call raises when it cannot do its job. They can be caught with try and except.",
  try: "The block that runs code which may raise an exception.",
  except: "The block that handles a matching exception raised inside a try block.",
  finally: "The block that always runs after try and except, even on an early return.",
  raise: "The statement that sends an exception up the call stack.",
  async: "Marks a function that can pause at an await and let other work run in the meantime.",
  await: "Pauses an async function until a promise or other awaitable value is ready.",
  coroutine: "The object returned by an async function. It runs when it is awaited or scheduled.",
  context: "The information around a call, such as the active context manager or the closure scope.",
  hashable: "A value whose hash never changes, so it can be a dict key or a set item. Tuples are hashable; lists are not.",
  "context manager": "An object used in a with block. It sets something up in __enter__ and always cleans it up in __exit__, even on an error.",
  manager: "In Python, a context manager is an object used in a with block. It sets something up and always cleans it up in __exit__.",
  /* --- JavaScript / web --- */
  closure_js: "A function that keeps access to the variables of the scope where it was created.",
  promise: "An object that represents a value that will be ready later. It is pending, fulfilled or rejected.",
  promises: "Objects that represent values that will be ready later. Each is pending, fulfilled or rejected.",
  callback: "A function passed to another function, to be called when the work is done.",
  event: "A signal that something happened, such as a click or a key press. Listeners react to it.",
  events: "Signals that something happened, such as a click or a key press. Listeners react to them.",
  dom: "The Document Object Model. It is the tree of page elements that JavaScript can read and change.",
  element: "One node in the DOM tree, such as a button or a paragraph, with its own tag, attributes and children.",
  prototype: "The object a JavaScript object inherits properties from. The prototype chain gives shared methods.",
  hoisting: "JavaScript moves function and var declarations to the top of their scope before the code runs.",
  equality: "The == operator converts types before comparing. The === operator compares type and value with no conversion.",
  arrow: "A short function syntax, such as (x) => x * 2. It keeps the this value of the outer scope.",
  module: "A separate file that exports values and imports what it needs from other files.",
  array: "An ordered list of values in JavaScript. Indexes start at 0 and it can change in place.",
  arrays: "Ordered lists of values in JavaScript. Indexes start at 0 and they can change in place.",
  async_js: "A way to write asynchronous code that looks like normal code, using async functions and await.",
  timeout: "A timer that runs a callback once after a given delay, set with setTimeout.",
  stack: "A last-in, first-out structure. The call stack also stores the function calls that are running.",
  queue: "A first-in, first-out structure. Items leave in the same order they arrived.",
  heap: "A tree-shaped structure where the smallest or largest item is always at the top, used for priority queues.",
  graph: "A set of nodes joined by edges. BFS and DFS are two ways to visit all reachable nodes.",
  node: "One item in a tree or graph, usually with a value and links to its neighbours or children.",
  nodes: "Items in a tree or graph, usually with a value and links to their neighbours or children.",
  tree: "A connected graph with no cycles, where each node has one parent and zero or more children.",
  binary: "A base-two number system that uses only 0 and 1. Each position is a power of two.",
  search: "The task of finding a value or a path. Binary search is fast on sorted data, and BFS or DFS works on graphs.",
  sorting: "Putting items in order. Good sorting algorithms take O(n log n) time.",
  "big o": "A way to describe how run time or memory grows as input size grows, ignoring constants.",
  complexity: "How the time or memory a program needs grows with the size of its input, written as Big-O.",
  hash: "A function that turns a key into a number used as an array index. The same key always gives the same hash.",
  memo: "A cache that stores results of earlier calls so the same work is not done twice.",
  "dynamic programming": "A method that solves a problem by combining answers to smaller, overlapping subproblems and saving each answer.",
  greedy: "An approach that picks the best-looking choice at each step and never takes it back.",
  backtracking: "A search that tries one choice, explores its result, and undoes the choice when it fails.",
  pointer: "A value that holds the memory address of another value, or (in two-pointer problems) an index that walks through a list.",
  pointer_js: "In two-pointer problems, an index that walks through a list from one or both ends.",
  "two pointers": "A technique that uses two indexes on a sequence, often to avoid a nested loop.",
  bfs: "Breadth-first search. It visits nodes level by level with a queue and finds the shortest path in an unweighted graph.",
  dfs: "Depth-first search. It goes as deep as possible along each branch before it steps back, using recursion or a stack.",
  /* --- Web, HTTP, React --- */
  html: "The markup language that gives a page its structure and meaning with tags such as <p> and <h1>.",
  css: "The style language that controls layout, colour, spacing and fonts on a web page.",
  box: "In CSS, every element is a box made of content, padding, border and margin.",
  flexbox: "A CSS layout mode that arranges items in one row or column and shares free space between them.",
  grid: "A CSS layout mode that places items in rows and columns, with named gaps and tracks.",
  selector: "The part of a CSS rule that chooses which elements get the styles, such as .card or #main.",
  specificity: "The rule that decides which CSS style wins when two rules set the same property.",
  semantic: "HTML elements that describe their meaning, such as <nav> and <main>, not just their look.",
  semantics: "The meaning of HTML elements. Semantic elements such as <nav> and <main> describe what they contain.",
  accessibility: "Making a site usable by people with disabilities, through good structure, labels, contrast and keyboard support.",
  aria: "A set of HTML attributes that describe a control to screen readers when plain HTML cannot say enough.",
  react: "A library that builds a user interface from reusable components whose output follows their state and props.",
  component: "A reusable part of a React or UI tree. It takes props as input and returns the markup for its part of the page.",
  components: "Reusable parts of a React or UI tree. Each takes props as input and returns the markup for its part of the page.",
  state: "The data a component keeps between renders. When state changes, the component renders again.",
  props: "The values passed into a React component from its parent. A component must not change its props.",
  hook: "A function such as useState or useEffect that lets a React component keep state or run side effects.",
  render: "The step that turns the current state and props into the page that the browser shows.",
  effect: "Code that runs after a render to handle things such as fetching data or subscribing to an event.",
  key: "A stable, unique value React uses to track list items between renders.",
  form: "The HTML element that collects input and sends it to a server. Each field needs a name and a label.",
  validation: "The checks that make sure data is present and in the right format before it is saved or sent.",
  http: "The protocol browsers and servers use to send requests and responses.",
  header: "A key-value line in an HTTP request or response, such as Content-Type or Authorization.",
  headers: "Key-value lines in an HTTP request or response, such as Content-Type or Authorization.",
  api: "A defined way for two programs to talk, often over HTTP with JSON data.",
  endpoint: "One URL in an API that does one job, such as GET /api/courses or POST /api/auth/login.",
  json: "A text format for structured data, built from objects, arrays, strings, numbers, true, false and null.",
  fetch: "The browser function that sends an HTTP request and returns a Promise for the response.",
  request: "A message from a client to a server that asks for a resource or sends data, with a method, URL and headers.",
  response: "The message a server sends back, with a status code, headers and a body.",
  cookie: "A small piece of data the browser stores and sends back to the same site with each request.",
  cache: "A store of results that can be reused, so the same slow work does not run again.",
  latency: "The time a request takes to travel to a server and back, before any data is processed.",
  bundle: "The JavaScript file or files a build tool produces from the source, which the browser downloads.",
  auth: "Proving an identity or checking permission. Authentication asks who you are; authorization asks what you may do.",
  token: "A small piece of text a language model reads or writes. In a login flow, a token is a string that proves who the user is.",
  authentication: "Proving who a user is, such as by checking an email and password at sign in.",
  authorization: "Deciding what a signed-in user is allowed to do or see.",
  session: "A record on the server that ties a token to a signed-in user, until the user signs out.",
  cors: "The browser rule that controls whether a page may request data from another origin.",
  xss: "Cross-site scripting. An attacker puts script into a page, usually through text the page did not escape.",
  injection: "When untrusted input is treated as code or a command. Prepared statements and escaping prevent it.",
  sql: "The query language for relational databases. Use bound parameters so input is data, never code.",
  sanitize: "To clean input or output so that dangerous content, such as script tags, cannot run.",
  escape: "To turn special characters into safe text, so the browser shows them instead of running them.",
  /* --- Machine learning, GenAI --- */
  feature: "One measurable input to a model, such as age or word count. Features are columns of the training data.",
  features: "The measurable inputs to a model, such as age or word count. They are the columns of the training data.",
  label: "Text that describes something. In HTML it names a form field and makes it easier to click. In ML it is the correct answer for a training example.",
  labels: "The correct answers for the training examples, which a supervised model tries to predict.",
  model: "A function with parameters that turns inputs into a prediction. Training fits the parameters to data.",
  training: "The process of changing a model's parameters so its predictions get closer to the true labels.",
  train: "To fit a model's parameters to data by reducing its loss over many examples.",
  overfitting: "When a model learns the training data too closely, including its noise, and fails on new data.",
  underfitting: "When a model is too simple to capture the pattern in the data, so it is wrong on both training and new data.",
  validation: "Checking a model on data it did not train on, to estimate how well it will work on new data.",
  test: "The held-out part of the data used once at the end, to measure how well the final model works.",
  split: "The division of data into train, validation and test sets so the model is judged on unseen examples.",
  regression: "A supervised task that predicts a number, such as a price or a temperature.",
  classification: "A supervised task that predicts a class, such as spam or not spam.",
  loss: "A number that says how wrong the model's predictions are. Training changes parameters to lower it.",
  gradient: "The direction and steepness of the loss. Gradient descent moves parameters against it to lower the loss.",
  epoch: "One full pass over the training data during training.",
  regularization: "A penalty that keeps a model simple, such as L1 or L2, to reduce overfitting.",
  precision: "Of the items the model marked positive, the share that are truly positive. Precision = TP / (TP + FP).",
  recall: "Of the truly positive items, the share the model found. Recall = TP / (TP + FN).",
  accuracy: "The share of all predictions that are correct. It can be misleading when classes are unbalanced.",
  "confusion matrix": "A table that shows true positives, true negatives, false positives and false negatives for a classifier.",
  precision_recall: "Precision is TP / (TP + FP). Recall is TP / (TP + FN).",
  clustering: "An unsupervised task that groups similar items together without given labels.",
  embedding: "A dense list of numbers that represents an item, such as a word or a document, so similar items are close together.",
  embeddings: "Dense lists of numbers that represent items, such as words or documents, so similar items are close together.",
  tokens: "Small pieces of text, such as words or parts of words, that a language model reads or writes.",
  prompt: "The text you give a language model to tell it what to do. Clear, specific prompts give better answers.",
  prompts: "The texts given to a language model to tell it what to do. Clear, specific prompts give better answers.",
  rag: "Retrieval-augmented generation. The system finds relevant documents first, then the model answers from them.",
  retrieval: "Finding the documents or passages that are most relevant to a question before the model answers.",
  grounding: "Tying a model's answer to real retrieved sources, so the answer is based on facts, not only on memory.",
  context: "The information around something. In a model call it is the prompt plus any retrieved text. In Python a context manager is the object used in a with block.",
  hallucination: "When a model states something false as if it were true. Grounding and checks reduce it.",
  temperature: "A setting that controls how random model output is. A low value gives steadier, more predictable answers.",
  evaluation: "A repeatable test that measures quality, such as accuracy on a fixed set of examples.",
  eval: "A repeatable test that measures model quality, such as accuracy on a fixed set of examples.",
  agent: "A model-driven program that can call tools, observe the results and take more steps toward a goal.",
  agents: "Model-driven programs that can call tools, observe results and take more steps toward a goal.",
  tool: "A function an agent or model can call to act, such as a search, a calculator or a database query.",
  tools: "Functions an agent or model can call to act, such as a search, a calculator or a database query.",
  "fine-tuning": "Further training of a pretrained model on your own examples, so it fits a narrow task or style.",
  bias: "A systematic unfair error in data or predictions that favours or harms one group.",
  privacy: "Keeping personal data safe: collect only what you need, protect it and do not expose it in prompts or logs.",
  "knowledge tracing": "The task of estimating what a learner knows from their past answers, so practice can fit them.",
  bkt: "Bayesian Knowledge Tracing. It keeps a probability that the learner knows a skill and updates it after each answer.",
  learning: "The process of gaining knowledge or skill. In machine learning, a model improves by reducing its loss on data.",
  mastery: "A high, evidence-backed level of understanding. In this app it is the class for learners who already know the skill.",
  calibration: "How well your confidence matches your accuracy. Perfect calibration means sure answers are right and unsure answers are often wrong.",
  /* --- Linux --- */
  shell: "The program that reads your commands and runs them, such as bash or zsh.",
  kernel: "The core of the operating system that controls hardware, memory and processes.",
  process: "A running program with its own memory and a process ID. The shell starts processes for you.",
  processes: "Running programs, each with its own memory and process ID.",
  permission: "The rule that says who may read, write or execute a file, shown as r, w and x for owner, group and others.",
  permissions: "The rules that say who may read, write or execute a file, shown as r, w and x for owner, group and others.",
  directory: "A folder that holds files and other directories. In Linux it is a path such as /home/ada.",
  path: "The location of a file in the directory tree. An absolute path starts at /; a relative path starts at the current directory.",
  pipe: "The | symbol. It sends the output of one command as the input of the next.",
  redirect: "Sending a command's output to a file or another stream, with >, >> or 2>.",
  stdin: "Standard input. The stream a program reads by default, often from the keyboard or a pipe.",
  stdout: "Standard output. The normal output stream of a command, which the terminal prints or a pipe can receive.",
  grep: "A tool that prints the lines of text that match a pattern.",
  sed: "A stream editor that changes text line by line, such as replacing a pattern in a file.",
  awk: "A text tool that processes files line by line and works well for picking columns, summing and simple reports.",
  sudo: "Run a command as the superuser, after your own permission check. It can change the whole system.",
  wildcard: "A pattern such as *.txt that a shell expands to the matching file names.",
  environment: "The set of named values, called environment variables, that each process receives, such as PATH and HOME.",
  signal: "A short message the system sends to a process, such as SIGTERM to ask it to stop or SIGKILL to force it.",
  socket: "One endpoint of a network connection, made of an IP address and a port.",
  port: "A number that names one service on a machine, such as 443 for HTTPS or 5174 for this app.",
  container: "A packaged process and its dependencies that run the same way on any machine, using the host kernel.",
  containerization: "Packaging a program with everything it needs so it runs the same way anywhere, as with Docker.",
  docker: "A tool for building and running containers from images.",
  ssh: "Secure Shell. It gives an encrypted terminal on a remote machine.",
  systemd: "The Linux service manager. It starts and stops services and collects their logs.",
  service: "A background program that systemd keeps running, such as a web server or a database.",
  log: "A file or stream where a program records what it did and what went wrong.",
  ssh_keys: "A public and private key pair used for SSH login without a password. A key is safer than a password.",
  /* --- Business English --- */
  subject: "The short line in an email that tells the reader what it is about.",
  tone: "The feeling a message gives, such as formal, friendly or firm. Keep it steady and polite.",
  formal: "Writing that follows standard rules and avoids slang, used with people you do not know well.",
  concise: "Short and clear, with no extra words. The reader gets the point fast.",
  clarity: "Writing so the reader understands at once: short sentences, plain words and one main idea.",
  structure: "The order of a message: opening, key point, details and next step.",
  summary: "A short restatement of the main points, with no new information.",
  paragraph: "A group of linked sentences about one idea. A clear paragraph starts with the main point.",
  active: 'The active voice puts the doer first: "The team wrote the report."',
  passive: 'The passive voice puts the action first: "The report was written." Use it only when the doer is unknown or unimportant.',
  jargon: "Special terms that only a group understands. Replace it with common words for a general reader.",
  grammar: "The rules that shape sentences: word order, tense agreement and punctuation.",
  audience: "The people who will read or hear a message. The audience decides how formal and detailed it should be.",
  negotiation: "A talk that aims to reach an agreement that both sides can accept.",
  persuasion: "Showing clear reasons and benefits so the reader chooses the action you suggest.",
  feedback: "Specific, kind comments on work. Good feedback names what worked, what to improve and how.",
  agenda: "The list of topics for a meeting, with a time or owner for each.",
  action: "The concrete next step a reader must take. Say who does what and by when.",
  verb: 'The word that shows an action or a state, such as "send", "is" or "approve".',
  tense: "The form of a verb that shows when something happens: past, present or future.",
  article: "A small word before a noun (a, an, the) that shows whether it is general or specific.",
  punctuation: "Marks such as commas, full stops and colons that make writing easier to read."
};
var ALIAS = {
  operator: "operator",
  operators: "operators",
  operations: "operation",
  values: "value",
  value: "value",
  item: "value",
  items: "value",
  result: "output",
  results: "output",
  output: "output",
  input: "feature",
  return: "returns",
  exception_js: "exception",
  errors: "exception",
  error: "exception",
  loops: "loop",
  loop: "loop",
  iteration: "loop",
  function: "function",
  functions: "function",
  method: "function",
  methods: "function",
  condition: "condition",
  conditionals: "condition",
  data: "data",
  training_data: "training",
  weights: "gradient",
  parameters: "gradient",
  hyperparameters: "regularization",
  transformer: "model",
  transformers: "model",
  tokens_llm: "token"
};
var EXTRA = {
  condition: "An expression that is True or False. if and while decide what to do from it.",
  function: "A named block of code that takes inputs, does one job and returns a result.",
  loop: "A block that repeats until a condition fails (while) or the items run out (for).",
  value: "A piece of data stored in a variable, such as a number, string or list.",
  output: "The result that a program or function produces for the reader or for the next step.",
  data: "The facts or records a program works with, such as numbers, text or rows.",
  weights: "The numbers inside a model that training adjusts. The model's predictions come from its weights.",
  "non-linear": "A relation where the output is not a straight multiple of the input. Activation functions let a neural network learn non-linear patterns.",
  rate: "A measure of how much something happens per unit. In training, the learning rate sets how far each step moves the weights.",
  estimate: "A calculated guess of a value from the data you have, such as a mastery estimate.",
  shrink: "To become smaller. In CSS flexbox, flex-shrink decides how much an item may shrink when space is short.",
  flex: "In CSS, flex is the short form for flex-grow, flex-shrink and flex-basis. A flex item is a child of a flex container.",
  visible: "Shown on the page and able to be seen. In CSS, visibility or display can hide or show an element.",
  focus: "The state of the element that receives keyboard input. A clear :focus style tells the user where they are.",
  tools: "Programs that help with a task. In Linux, grep, sed and awk are text tools.",
  counts: "The numbers of lines, words or matches found, for example from wc or grep -c.",
  sort: "To put items in order. In a shell, the sort command sorts lines; in code, sort() orders a list.",
  load: "The amount of work a system must handle. Load average shows how many processes wait for the CPU.",
  disk: "A storage device for files and programs that keeps its data after the machine is switched off.",
  bottleneck: "The slowest part of a system, which limits the speed of the whole.",
  word: "A single unit of language. A plain, exact word is easier to read than a rare one.",
  language: "The words and grammar a group uses to communicate. Clear language is short and direct.",
  phrase: 'A small group of words that work together, such as "in the meantime".',
  step: "One action in a process. A clear message tells the reader each next step.",
  next: "The following item or action. A clear next step says who does what and by when.",
  meeting: "A planned talk between people. A good meeting has an agenda, a time limit and clear action points.",
  goal: "The result you want to reach. A clear goal is specific and can be checked.",
  report: "A written document that presents facts and findings in a clear order.",
  question: "A sentence that asks for information. Open questions (What, How) invite a fuller answer.",
  recommendation: "Advice about what to do, with a reason. State the recommendation first, then the evidence.",
  situation: "The background of a story or problem. In a STAR answer, S is the Situation in one or two lines.",
  result: "The outcome you reached, with its effect and a number when possible.",
  introduction: "The first part of a talk or text. It says who you are, what you will cover and why it matters.",
  repeat: "To say again. Ask the speaker to repeat a point you did not catch, or repeat it back to confirm.",
  point: "The main idea a speaker or sentence makes. Note one key point per line.",
  reason: "Why something is true or why you suggest an action. A clear reason supports the claim.",
  trade: "A trade-off gives one thing to get another. A fair trade gives each side something it values.",
  thread: "A smaller unit of work inside one process. Threads in the same process share memory.",
  program: "A set of instructions written to make a computer do a task.",
  memory: "The working storage a program uses for values at run time. Each process has its own memory space."
};
var norm = (t) => String(t || "").trim().toLowerCase().replace(/[^a-z0-9\s-]/g, "");
function clauseFor(term, sentences) {
  const re = new RegExp(`\\b${String(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  const sentence = (sentences || []).find((s) => re.test(s));
  if (!sentence) return "";
  const clean2 = String(sentence).replace(/\s+/g, " ").trim();
  if (clean2.length <= 180) return `In this lesson: \u201C${clean2}\u201D`;
  const parts = clean2.split(/(?<=[,;:])\s+/);
  const hit = parts.find((p) => re.test(p));
  const text = (hit || clean2).trim();
  return `In this lesson: \u201C${text.length > 180 ? `${text.slice(0, 177)}\u2026` : text}\u201D`;
}
function defineTerm(term, sentences = []) {
  const key = norm(term);
  const found = D[key] || EXTRA[key] || D[ALIAS[key]];
  if (found) return found;
  return clauseFor(term, sentences);
}
var hasDefinition = (term) => {
  const key = norm(term);
  return !!(D[key] || EXTRA[key] || D[ALIAS[key]]);
};

// server/content/uploadCourse.js
var STOP = /* @__PURE__ */ new Set([
  "because",
  "between",
  "through",
  "without",
  "another",
  "however",
  "therefore",
  "something",
  "different",
  "example",
  "examples",
  "usually",
  "learning",
  "learners",
  "should",
  "would",
  "could",
  "their",
  "there",
  "these",
  "those",
  "which",
  "while",
  "where",
  "about",
  "above",
  "after",
  "before",
  "being",
  "under",
  "other",
  "every",
  "always",
  "never",
  "often",
  "first",
  "second",
  "called",
  "using",
  "makes"
]);
var clean = (s) => s.replace(/\s+/g, " ").trim();
var words = (s) => s.split(" ").filter(Boolean);
var sentencesOf = (text) => clean(text).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 20 && /[A-Za-z]/.test(s));
var isHeading = (line) => /^#{1,4}\s+/.test(line) || /^\d+[.)]\s+\S/.test(line) || /^[A-Za-z][^.!?]*$/.test(line) && words(line).length <= 9 && line.length <= 70;
function sectionsOf(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections = [];
  let current = { title: "", text: "" };
  lines.forEach((line) => {
    if (isHeading(line)) {
      if (clean(current.text).length > 60) sections.push(current);
      current = { title: clean(line.replace(/^#{1,4}\s+/, "").replace(/^\d+[.)]\s+/, "")), text: "" };
    } else {
      current.text += ` ${line}`;
    }
  });
  if (clean(current.text).length > 0) sections.push(current);
  const usable = sections.filter((s) => clean(s.text).length >= 60);
  if (usable.length >= 2) return usable.slice(0, 8);
  const all3 = sentencesOf(text);
  const parts = Math.min(8, Math.max(2, Math.round(all3.length / 5)));
  const size = Math.ceil(all3.length / parts);
  const chunks = [];
  for (let i = 0; i < all3.length; i += size) chunks.push({ title: "", text: all3.slice(i, i + size).join(" ") });
  return chunks.filter((c) => clean(c.text).length >= 60).slice(0, 8);
}
function titleOf(section, index, fallback) {
  if (section.title && section.title.length >= 3) return section.title.slice(0, 70);
  const first = sentencesOf(section.text)[0] || fallback;
  return `${words(first).slice(0, 6).join(" ").replace(/[.,;:]$/, "")}\u2026`;
}
var termsOf = (text) => {
  const found = /* @__PURE__ */ new Map();
  words(text.replace(/[^A-Za-z\s-]/g, " ")).forEach((raw) => {
    const w = raw.replace(/^-|-$/g, "");
    if (w.length < 5 || STOP.has(w.toLowerCase())) return;
    found.set(w, (found.get(w) || 0) + 1);
  });
  return [...found.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([w]) => w);
};
function clozeItem({ sentence, term, distractors, id, difficulty, style }) {
  const blanked = clean(sentence).replace(new RegExp(`\\b${term}\\b`), "____");
  const options = [...distractors];
  const seed = Number(String(id).replace(/\D/g, "")) || 0;
  const answer = seed % Math.max(1, options.length + 1);
  options.splice(answer, 0, term);
  const source = blanked.length > 220 ? `${blanked.slice(0, 217)}\u2026` : blanked;
  const stems = {
    challenge: `Push further. In your material: \u201C${source}\u201D`,
    evidence: `Evidence check. Your material says: \u201C${source}\u201D`,
    misconception: `Spot the trap. In your material: \u201C${source}\u201D`,
    scaffold: `Step one. Your material says: \u201C${source}\u201D`
  };
  const hint = style === "scaffold" ? ` Hint: the missing word starts with \u201C${term[0]}\u201D and has ${term.length} letters.` : "";
  return {
    id,
    text: `${stems[style] || stems.evidence}${hint}`,
    options,
    answer,
    explanation: `Your material says: \u201C${clean(sentence)}\u201D`,
    difficulty,
    style
  };
}
function misconceptionItem({ sentences, termPool, sectionIndex, questionNo, id, difficulty }) {
  const picked = sentences.slice(0, 3).filter((s) => s.length <= 220);
  if (picked.length < 3) return null;
  const target = picked[picked.length - 1];
  const realTerm = termsOf(target)[0];
  const fakeTerm = termPool.find((t) => t !== realTerm && !target.includes(t));
  if (!realTerm || !fakeTerm) return null;
  const altered = target.replace(new RegExp(`\\b${realTerm}\\b`), fakeTerm);
  const wrongAt = (sectionIndex + questionNo) % 4;
  const options = picked.map((s) => s.length > 220 ? `${s.slice(0, 217)}\u2026` : s);
  options.splice(wrongAt, 0, altered.length > 220 ? `${altered.slice(0, 217)}\u2026` : altered);
  return {
    id,
    text: "One of these sentences is NOT what your material says. Which one is false?",
    options,
    answer: wrongAt,
    explanation: `Your material says: \u201C${clean(target)}\u201D`,
    difficulty,
    style: "misconception"
  };
}
function contextItem({ term, sentences, id, difficulty, style }) {
  const pool = sentences.filter((s) => s.length <= 200);
  if (pool.length < 4) return null;
  const correctSentence = pool.find((s) => new RegExp(`\\b${term}\\b`).test(s));
  if (!correctSentence) return null;
  const others = pool.filter((s) => s !== correctSentence).slice(0, 6);
  const choices = [correctSentence];
  for (let i = 0; i < others.length && choices.length < 4; i += 1) {
    const cand = others[(i * 2 + term.length) % others.length];
    if (cand && !choices.includes(cand)) choices.push(cand);
  }
  if (choices.length < 4) return null;
  const answer = (term.length + choices.length) % choices.length;
  const ordered = [...choices];
  const correct = ordered.splice(0, 1)[0];
  ordered.splice(answer, 0, correct);
  return {
    id,
    text: `Which statement from your material mentions \u201C${term}\u201D?`,
    options: ordered.map((s) => s.length > 200 ? `${s.slice(0, 197)}\u2026` : s),
    answer,
    explanation: `Your material says: \u201C${clean(correctSentence)}\u201D`,
    difficulty,
    style
  };
}
function trueFalseItem({ sentence, id, difficulty, style }) {
  const s = clean(sentence);
  if (s.length < 30 || s.length > 220) return null;
  return {
    id,
    text: `True or false: \u201C${s}\u201D`,
    options: ["True \u2014 this is what your material says.", "False \u2014 this is not in your material."],
    answer: 0,
    explanation: `Your material says: \u201C${s}\u201D`,
    difficulty,
    style
  };
}
var MIN_QUESTIONS = 4;
var difficultyFor = (style, lessonIndex, easy) => {
  if (style === "scaffold") return lessonIndex < 3 ? "easy" : easy ? "easy" : "medium";
  if (style === "challenge") return lessonIndex === 0 ? "medium" : "hard";
  return easy ? "easy" : lessonIndex < 3 ? "medium" : "hard";
};
function questionsFor(section, lessonIndex, termPool, uploadId, lessonNo, style) {
  const sentences = sentencesOf(section.text).filter((s) => words(s).length >= 8);
  const picked = [];
  const usedTerms = /* @__PURE__ */ new Set();
  const MAX = 30;
  const push = (q10) => {
    if (q10 && picked.length < MAX) picked.push(q10);
  };
  sentences.forEach((sentence) => {
    if (picked.length >= MAX) return;
    const terms = termsOf(sentence).slice(0, 3);
    terms.forEach((term) => {
      if (picked.length >= MAX) return;
      if (usedTerms.has(term)) return;
      usedTerms.add(term);
      const distractors = termPool.filter((t) => t !== term).slice(0, 12);
      const pickedDistractors = [];
      const startAt = (lessonIndex + picked.length) % Math.max(1, distractors.length);
      for (let i = 0; i < distractors.length && pickedDistractors.length < 3; i += 1) {
        const cand = distractors[(startAt + i) % distractors.length];
        if (cand && cand !== term && !pickedDistractors.includes(cand)) pickedDistractors.push(cand);
      }
      if (pickedDistractors.length < 3) return;
      push(clozeItem({
        sentence,
        term,
        distractors: pickedDistractors,
        id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
        difficulty: difficultyFor(style, lessonIndex, lessonIndex < 2),
        style
      }));
    });
  });
  const topTerms = termsOf(section.text).slice(0, 6);
  topTerms.forEach((term) => {
    if (picked.length >= MAX) return;
    push(contextItem({
      term,
      sentences,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: difficultyFor(style, lessonIndex, true),
      style
    }));
  });
  sentences.slice(0, 10).forEach((sentence) => {
    if (picked.length >= MAX) return;
    push(trueFalseItem({
      sentence,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: "easy",
      style
    }));
  });
  if (sentences.length >= 3 && picked.length < MAX) {
    const trap = misconceptionItem({
      sentences,
      termPool,
      sectionIndex: lessonIndex,
      questionNo: picked.length,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: lessonIndex < 2 ? "medium" : "hard"
    });
    push(trap);
  }
  if (picked.length < MIN_QUESTIONS) {
    const pool = [.../* @__PURE__ */ new Set([...termsOf(section.text), ...termPool])];
    const usable = sentences.length ? sentences : [clean(section.text)].filter(Boolean);
    const addUnique = (item) => {
      if (item && picked.length < MIN_QUESTIONS && !picked.some((p) => p.text === item.text)) picked.push(item);
    };
    for (const sentence of usable) {
      for (const term of termsOf(sentence)) {
        if (picked.length >= MIN_QUESTIONS) break;
        const distractors = pool.filter((t) => t !== term).slice(0, 12);
        const chosen = [];
        const startAt = (sentence.length + picked.length) % Math.max(1, distractors.length);
        for (let i = 0; i < distractors.length && chosen.length < 3; i += 1) {
          const cand = distractors[(startAt + i) % distractors.length];
          if (cand && cand !== term && !chosen.includes(cand)) chosen.push(cand);
        }
        if (chosen.length < 3) continue;
        addUnique(
          clozeItem({
            sentence,
            term,
            distractors: chosen,
            id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
            difficulty: difficultyFor(style, lessonIndex, true),
            style
          })
        );
      }
    }
    for (const sentence of usable) {
      if (picked.length >= MIN_QUESTIONS) break;
      addUnique(
        trueFalseItem({
          sentence,
          id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
          difficulty: "easy",
          style
        })
      );
    }
  }
  return picked;
}
function buildCourseLessons(text, uploadId, { classKey = "discovery" } = {}) {
  const source = clean(String(text || ""));
  if (source.length < 120) return [];
  const algorithm = algorithmFor(classKey);
  const style = algorithm.questionStyle;
  const termPool = termsOf(source);
  const sections = sectionsOf(text);
  const lessons = sections.map((section, i) => {
    const sentences = sentencesOf(section.text);
    const intro = sentences.slice(0, 2).join(" ") || clean(section.text).slice(0, 320);
    const points = sentences.slice(2, 6).map((s) => s.length > 180 ? `${s.slice(0, 177)}\u2026` : s);
    const glossary = termsOf(section.text).slice(0, 8).map((term) => ({
      term,
      sentence: defineTerm(term, sentences)
    }));
    const youtubeQuery = encodeURIComponent(`${titleOf(section, i, "")} ${termsOf(section.text).slice(0, 3).join(" ")}`.trim());
    const sourceText = clean(section.text);
    return {
      id: `up${uploadId}-l${i + 1}`,
      title: titleOf(section, i, `Part ${i + 1}`),
      level: i === 0 ? "Beginner" : i < 3 ? "Intermediate" : "Advanced",
      minutes: 8 + i,
      intro: intro.length > 420 ? `${intro.slice(0, 417)}\u2026` : intro,
      points: points.length ? points : [intro],
      glossary,
      youtubeQuery,
      sourceText,
      code: "",
      algorithm: algorithm.key,
      questionStyle: style,
      questions: questionsFor(section, i, termPool, uploadId, i + 1, style)
    };
  });
  const ordered = algorithm.order(lessons);
  return ordered.map((l, i) => ({ ...l, order: i + 1 }));
}
function buildQuestionsForSection(sectionText, uploadId, lessonNo, classKey = "discovery") {
  const algorithm = algorithmFor(classKey);
  const style = algorithm.questionStyle;
  const termPool = termsOf(sectionText);
  const section = { title: "", text: sectionText };
  return questionsFor(section, Math.max(0, (lessonNo || 1) - 1), termPool, uploadId, lessonNo || 1, style);
}

// server/classStrategies.js
var CLASS_TEACHING = {
  mastery: {
    name: "ASCEND",
    zone: "Mastery",
    explanation: "Very short rule. Advanced terms only. No basic notes.",
    questions: "Challenge items: hard first, then medium. Basic items are skipped when harder ones exist.",
    difficulty: "Advanced: hard \u2192 medium",
    feedback: "Concise. The rule and the next step only."
  },
  impostor: {
    name: "ANCHOR",
    zone: "Impostor",
    explanation: "Short reminder that points out what you already know correctly.",
    questions: "Confidence ladder: easy wins first, then climb to medium and hard.",
    difficulty: "Gradual: easy \u2192 medium \u2192 hard",
    feedback: "Builds confidence. Shows what you got right and what to trust."
  },
  blindspot: {
    name: "PRISM",
    zone: "Blind Spot",
    explanation: "Names the wrong assumption and compares it with the correct rule.",
    questions: "Trap items: one option is a common misconception. Tricky items first.",
    difficulty: "Tricky: medium \u2192 hard, with the trap item first",
    feedback: "Corrective. Says why the wrong idea fails, with a counterexample."
  },
  discovery: {
    name: "LANTERN",
    zone: "Discovery",
    explanation: "Simple words, step by step, with a picture from daily life.",
    questions: "Guided items with a hint. Easiest first, then medium and hard.",
    difficulty: "Gentle: easy \u2192 medium \u2192 hard",
    feedback: "Supportive. Walks through every step after a wrong answer."
  }
};
var DIFFICULTY = /* @__PURE__ */ new Set(["easy", "medium", "hard"]);
function prepareQuestions(classKey, bank = []) {
  const list = (bank || []).filter(Boolean).map((q10) => {
    const d = String(q10.difficulty || "").toLowerCase();
    return { ...q10, difficulty: DIFFICULTY.has(d) ? d : "medium" };
  });
  const easy = list.filter((q10) => q10.difficulty === "easy");
  const medium = list.filter((q10) => q10.difficulty === "medium");
  const hard = list.filter((q10) => q10.difficulty === "hard");
  const pickLadder = (e, m, h) => {
    const picked2 = [...e, ...m, ...h];
    const seen = new Set(picked2.map((q10) => q10.id));
    for (const q10 of [...easy, ...medium, ...hard]) {
      if (picked2.length >= 4) break;
      if (!seen.has(q10.id)) {
        picked2.push(q10);
        seen.add(q10.id);
      }
    }
    return picked2;
  };
  if (classKey === "mastery") {
    let picked2 = [...hard, ...medium].slice(0, 6);
    if (picked2.length < 4) picked2 = [...picked2, ...easy.slice(0, 4 - picked2.length)];
    return picked2.map((q10) => ({
      ...q10,
      style: "challenge",
      brief: "ASCEND challenge. Apply the rule directly. No hints.",
      hint: "",
      challenge: true
    }));
  }
  if (classKey === "impostor") {
    const picked2 = pickLadder(easy.slice(0, 3), medium.slice(0, 3), hard.slice(0, 2));
    return picked2.map((q10) => ({
      ...q10,
      style: "evidence",
      brief: "ANCHOR evidence check. Answer on your own first \u2014 you know more than you think.",
      hint: ""
    }));
  }
  if (classKey === "blindspot") {
    const traps = list.filter((q10) => q10.style === "misconception");
    const rest = [...medium, ...hard].filter((q10) => q10.style !== "misconception");
    let picked2 = [...traps, ...rest].slice(0, 7);
    if (picked2.length < 4) picked2 = [...picked2, ...easy.slice(0, 4 - picked2.length)];
    return picked2.map((q10) => ({
      ...q10,
      style: "misconception",
      brief: "PRISM trap check. One option matches a common wrong assumption. Find it and prove why it fails.",
      hint: "",
      trap: true
    }));
  }
  const picked = pickLadder(easy.slice(0, 4), medium.slice(0, 2), hard.slice(0, 2));
  return picked.map((q10) => ({
    ...q10,
    style: "scaffold",
    brief: "LANTERN guided step. Read slowly. Use the hint if you need it.",
    hint: q10.hint || "Hint: read the question again. Find the key word, then test each option against it."
  }));
}
function questionPreview(classKey, bank = []) {
  const verb = { mastery: "Challenge", impostor: "Evidence check", blindspot: "Trap check", discovery: "Guided step" }[classKey] || "Question";
  return (bank || []).map((q10, i) => ({ n: i + 1, kind: verb, text: String(q10?.text || "").trim() }));
}
var firstSentence = (value) => {
  const s = String(value || "").trim();
  const m = s.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
};
var clipText = (value, n = 140) => {
  const s = String(value || "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, "")}\u2026` : s;
};
function studyPlan(classKey, lesson, bank = []) {
  const points = Array.isArray(lesson?.points) ? lesson.points.filter(Boolean) : [];
  const intro = String(lesson?.intro || "");
  const count = bank.length;
  const found = count ? `You will answer ${count} question${count === 1 ? "" : "s"} in this lesson.` : "";
  const questions = questionPreview(classKey, bank);
  const strategy = CLASS_TEACHING[classKey] || CLASS_TEACHING.discovery;
  if (classKey === "mastery") {
    return {
      label: "Power sheet",
      focus: "Compress and extend",
      intro: `Compressed view. ${firstSentence(intro)} ${found} Hardest challenge item first. No basic notes.`.replace(/\s+/g, " ").trim(),
      points: points.slice(-3),
      steps: ["Skim the power sheet", "Name the one rule in your own words", "Apply it to the hardest challenge item", "Extend it to a new case"],
      watchOut: "Do not re-read what you already know. Move straight to the hard item.",
      questionLabel: "Challenge item",
      questions,
      strategy
    };
  }
  if (classKey === "impostor") {
    return {
      label: "Evidence sheet",
      focus: "Proof of competence",
      intro: `Evidence view. ${intro} ${found} You already know more than you think. Start with an easy win, then climb slowly. Answer on your own first.`.replace(/\s+/g, " ").trim(),
      points: points.slice(0, 4),
      steps: ["Answer one easy item on your own first", "Rate your confidence honestly", "Read the proof of what you got right", "Climb to the next level with the same trust"],
      watchOut: "Trust your first correct idea. You have earned it.",
      questionLabel: "Evidence item",
      questions,
      strategy
    };
  }
  if (classKey === "blindspot") {
    return {
      label: "Trap map",
      focus: "Confront and rebuild",
      intro: `Contrast view. ${found} Every item hides a common wrong assumption. Find it, then replace it with the true rule. ${firstSentence(intro)}`.replace(/\s+/g, " ").trim(),
      points: points.map((p, i) => i === 0 ? `Watch out: ${p}` : `True rule: ${p}`),
      steps: ["Spot the assumption behind the wording", "Say why that assumption fails", "Compare the wrong option with the true rule", "Re-test with the next trap item"],
      watchOut: "Feeling sure is not the same as being right. Check the rule, not the feeling.",
      questionLabel: "Misconception trap",
      questions,
      strategy
    };
  }
  return {
    label: "Guided path",
    focus: "Illuminate the basics",
    intro: `Guided view. ${intro} ${found} We start with the easiest step and move up slowly. Each question has a hint.`.replace(/\s+/g, " ").trim(),
    points,
    steps: ["Read the first basic idea slowly", "Look at the simple picture", "Try the easy guided item with a hint", "Say the idea back in one simple line"],
    watchOut: "Take your time. Choose Guess or Unsure when that is true.",
    questionLabel: "Guided item",
    questions,
    strategy
  };
}
var cleanCore = (value) => String(value || "").replace(/^Your material says:\s*/i, "").replace(/^[“"]([\s\S]*)[”"]$/, "$1").trim();
var ANALOGIES = [
  [/\b(type|types|int|integer|float|str|bool|boolean)\b/i, "types are like boxes in a kitchen. One box holds numbers, another holds words. Pick the box that matches the value."],
  [/\b(list|lists|array|arrays|index|element|elements)\b/i, "a list is like a row of numbered lockers. Each locker has one number and holds one item."],
  [/\b(function|functions|return|returns|argument|parameter)\b/i, "a function is like a machine in a factory. You put input in, and one result comes out."],
  [/\b(loop|loops|for|while|repeat|iterate|iteration)\b/i, "a loop is like walking around a track again and again until you reach the stop sign."],
  [/\b(variable|variables|assign|name|names)\b/i, "a variable is like a label on a box. The label points to the box. The label is not the box itself."],
  [/\b(string|strings|text|character)\b/i, "a string is like a row of letters on a magnetic board. The order of the letters matters."],
  [/\b(dict|dictionary|map|key|keys|value)\b/i, "a dictionary is like a phone book. You look up a name and get the number next to it."],
  [/\b(if|condition|true|false)\b/i, "a condition is like a light switch. It is either on (true) or off (false), and the code follows that path."],
  [/\b(operator|operators|plus|minus|divide|division|multiply)\b/i, "operators are like kitchen tools. Each tool does one job, such as cutting or mixing."],
  [/\b(class|classes|object|objects|method|attribute)\b/i, "a class is like a recipe. An object is the cake you bake from it."],
  [/\b(prompt|token|tokens|model|llm|ai)\b/i, "a prompt is like a clear request to a helper. Clear words give a better answer."],
  [/\b(select|query|table|database|sql|row|rows|column)\b/i, "a database table is like a spreadsheet. Each row is one record and each column is one field."],
  [/\b(commit|branch|merge|git|repository)\b/i, "a git branch is like a fresh copy of a page. You can try ideas there without spoiling the main page."]
];
var DEFAULT_ANALOGY = "this rule is like a recipe step. Do the first step, then the next, and the result follows.";
function analogyFor(question) {
  const hay = `${question?.text || ""} ${(question?.options || []).join(" ")} ${question?.explanation || ""}`;
  const hit = ANALOGIES.find(([re]) => re.test(hay));
  return hit ? hit[1] : DEFAULT_ANALOGY;
}
function explanationFor(classKey, question, pick = null) {
  const text = String(question?.text || "").trim();
  const options = Array.isArray(question?.options) ? question.options.map(String) : [];
  const answer = Number(question?.answer);
  const right = options[answer] != null ? options[answer] : "";
  const picked = Number.isInteger(pick) && pick >= 0 && pick < options.length ? pick : null;
  const wrong = picked != null && picked !== answer ? options[picked] : "";
  const baseRaw = String(question?.explanation || "").trim() || (right ? `The correct answer is \u201C${right}\u201D.` : "");
  const core = cleanCore(baseRaw) || "The correct option is the one that follows the lesson rule.";
  const decoy = options.find((o, i) => i !== answer && o !== wrong) || options.find((o, i) => i !== answer) || "";
  const first = firstSentence(core);
  if (classKey === "mastery") {
    return wrong ? `Rule: ${clipText(first, 95)} \u2192 \u201C${clipText(right, 70)}\u201D. \u201C${clipText(wrong, 55)}\u201D breaks this rule. Apply the rule to the next case.` : `Rule: ${clipText(first, 95)} \u2192 \u201C${clipText(right, 70)}\u201D. Now apply it to a harder case.`;
  }
  if (classKey === "impostor") {
    return wrong ? `You know more than you think. ${clipText(first, 115)} The detail to add: \u201C${clipText(right, 70)}\u201D is right, not \u201C${clipText(wrong, 55)}\u201D. Add it, then answer the next one on your own.` : `You already know this. ${clipText(first, 115)} You chose \u201C${clipText(right, 70)}\u201D and you were right. Trust your answer on the next one.`;
  }
  if (classKey === "blindspot") {
    if (wrong) {
      return `Misconception: \u201C${clipText(wrong, 70)}\u201D feels right, but it is the trap. Why it fails: ${clipText(core, 160)} Counterexample: this question gives \u201C${clipText(right, 70)}\u201D, not \u201C${clipText(wrong, 55)}\u201D. Compare: \u201C${clipText(right, 70)}\u201D follows the rule; \u201C${clipText(wrong, 55)}\u201D breaks it. Correction: the answer is \u201C${clipText(right, 70)}\u201D.`;
    }
    return `Trap avoided \u2014 now check why. A common wrong pick is \u201C${clipText(decoy, 65)}\u201D. Rule: ${clipText(core, 160)} Compare: only \u201C${clipText(right, 70)}\u201D follows the rule; \u201C${clipText(decoy, 55)}\u201D does not.`;
  }
  const parts = (core.match(/[^.!?]+[.!?]+/g) || [core]).map((s) => s.trim()).filter(Boolean);
  const steps = parts.map((s, i) => `Step ${i + 2}: ${clipText(s, 150)}`).join(" ");
  const last = parts.length + 2;
  const start = wrong ? "That is okay. A wrong answer is only a step we have not learned yet. Let us walk through it slowly." : "Well done. You followed every step.";
  return `${start} Step 1: Read the question: \u201C${clipText(text, 110)}\u201D. ${steps} Step ${last}: So the answer is \u201C${clipText(right, 80)}\u201D${wrong ? `, not \u201C${clipText(wrong, 60)}\u201D` : ""}. Simple picture: ${analogyFor(question)} You are ready for the next one.`;
}

// server/nlp/preprocess.js
var STOP_WORDS = /* @__PURE__ */ new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "done",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "here",
  "hers",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "me",
  "more",
  "most",
  "my",
  "no",
  "not",
  "of",
  "on",
  "one",
  "only",
  "or",
  "other",
  "our",
  "out",
  "over",
  "own",
  "same",
  "she",
  "should",
  "so",
  "some",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "too",
  "under",
  "up",
  "us",
  "use",
  "used",
  "using",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "about",
  "after",
  "again",
  "all",
  "also",
  "because",
  "before",
  "between",
  "both",
  "during",
  "each",
  "few",
  "many",
  "much",
  "now",
  "off",
  "once",
  "please",
  "tell",
  "give",
  "show",
  "want",
  "need",
  "know",
  "let",
  "lets",
  "make",
  "makes",
  "made",
  "get",
  "gets",
  "say",
  "says",
  "said",
  "see",
  "thing",
  "things",
  "something",
  "anything",
  "really",
  "actually",
  "explain",
  "explanation",
  "define",
  "definition",
  "meaning",
  "mean",
  "means",
  "summary",
  "summarize",
  "summarise",
  "quiz",
  "question",
  "questions",
  "understand"
]);
var cleanSpace = (s) => String(s || "").replace(/\s+/g, " ").trim();
function cleanText(input) {
  return String(input || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function normalizeText(input) {
  return cleanText(input).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9\s-]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
}
function tokenize(text) {
  const norm2 = normalizeText(text);
  return norm2 ? norm2.split(" ") : [];
}
function stem(word) {
  let w = String(word || "").toLowerCase();
  if (w.length <= 3) return w;
  if (w.endsWith("ies") && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith("sses") || w.endsWith("ches") || w.endsWith("shes") || w.endsWith("xes") || w.endsWith("zes")) {
    return w.slice(0, -2);
  }
  if (w.endsWith("ing") && w.length > 5) return w.slice(0, -3);
  if (w.endsWith("ed") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) return w.slice(0, -1);
  return w;
}
function contentWords(text) {
  return tokenize(text).filter((w) => w.length > 2 && !STOP_WORDS.has(w)).map(stem).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}
function splitSentences(text) {
  const flat = cleanText(text).replace(/\n+/g, " ");
  if (!flat) return [];
  return flat.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'`(])/).map((s) => s.trim()).filter(Boolean);
}
var looksLikeHeading = (line) => /^#{1,4}\s+\S/.test(line) || /^\d+[.)]\s+\S/.test(line) || line.length <= 70 && line.split(" ").length <= 9 && /^[A-Z0-9]/.test(line) && !/[.!?,;:]$/.test(line);
var headingTitle = (line) => line.replace(/^#{1,4}\s+/, "").replace(/^\d+[.)]\s+/, "").trim();
function segmentSections(text) {
  const source = cleanText(text);
  if (!source) return [];
  const blocks = source.split(/\n\s*\n/).map((b) => b.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  const sections = [];
  let title = "";
  for (const block of blocks) {
    if (blocks.length > 1 && looksLikeHeading(block) && block !== blocks[blocks.length - 1]) {
      title = headingTitle(block);
      continue;
    }
    sections.push({ title, text: block });
    title = "";
  }
  return sections;
}
var splitLongSentence = (sentence, maxChars) => {
  if (sentence.length <= maxChars) return [sentence];
  const out = [];
  let line = "";
  for (const word of sentence.split(" ")) {
    if (line && line.length + word.length + 1 > maxChars) {
      out.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) out.push(line);
  return out;
};
function chunkText(text, { maxChars = 800, overlapSentences = 1, minChars = 20 } = {}) {
  const sections = segmentSections(text);
  const chunks = [];
  for (const section of sections) {
    const sentences = splitSentences(section.text).flatMap((s) => splitLongSentence(s, maxChars));
    if (!sentences.length) continue;
    let buffer = [];
    let size = 0;
    const flush = (final) => {
      if (buffer.length) {
        const content = cleanSpace(buffer.join(" "));
        if (content.length >= minChars && !(chunks.length && chunks[chunks.length - 1].content === content)) {
          chunks.push({ index: chunks.length, heading: section.title || "", content });
        }
      }
      buffer = !final && overlapSentences > 0 ? buffer.slice(-overlapSentences) : [];
      size = buffer.reduce((s, x) => s + x.length + 1, 0);
    };
    for (const sentence of sentences) {
      if (buffer.length && size + sentence.length + 1 > maxChars) flush(false);
      buffer.push(sentence);
      size += sentence.length + 1;
    }
    flush(true);
  }
  return chunks;
}

// server/nlp/embeddings.js
var EMBEDDING_DIM = 384;
var fnv1a = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
var trigrams = (word) => {
  const padded = `^${word}$`;
  const out = [];
  for (let i = 0; i + 3 <= padded.length; i += 1) out.push(padded.slice(i, i + 3));
  return out;
};
function embed(text) {
  const vector = new Float32Array(EMBEDDING_DIM);
  const words2 = contentWords(text);
  const add2 = (feature, weight) => {
    const h = fnv1a(feature);
    const sign = fnv1a(`sign:${feature}`) % 2 === 0 ? 1 : -1;
    vector[h % EMBEDDING_DIM] += sign * weight;
  };
  words2.forEach((word, i) => {
    add2(`w:${word}`, 1);
    if (i + 1 < words2.length) add2(`b:${word}_${words2[i + 1]}`, 0.55);
    trigrams(word).forEach((g) => add2(`g:${g}`, 0.35));
  });
  let norm2 = 0;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) norm2 += vector[i] * vector[i];
  norm2 = Math.sqrt(norm2);
  if (norm2 > 0) {
    for (let i = 0; i < EMBEDDING_DIM; i += 1) vector[i] /= norm2;
  }
  return Array.from(vector, (v) => Math.round(v * 1e6) / 1e6);
}
function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

// server/nlp/corpus.js
var MAX_QUESTIONS_PER_LESSON = 12;
function overviewChunk(courseId, track2) {
  const titles = (track2.lessons || []).map((l) => l.title).filter(Boolean);
  const content = `${track2.title}. This course has ${titles.length} lessons: ${titles.join("; ")}.`;
  return {
    id: `${courseId}:overview:0`,
    courseId,
    lessonId: "",
    title: track2.title,
    courseTitle: track2.title,
    owner: "curriculum",
    overview: true,
    lessonTitles: titles,
    content,
    code: "",
    questions: [],
    vector: embed(`${track2.title} ${content}`)
  };
}
function lessonChunks(lesson, { courseId, courseTitle, owner }) {
  const text = [lesson.title, lesson.intro, ...Array.isArray(lesson.points) ? lesson.points : [], lesson.sourceText || ""].filter(Boolean).join("\n\n");
  const pieces = chunkText(text, { maxChars: 800, overlapSentences: 1 });
  const questions = (Array.isArray(lesson.questions) ? lesson.questions : []).slice(0, MAX_QUESTIONS_PER_LESSON).filter((q10) => q10 && q10.text && Array.isArray(q10.options)).map((q10) => ({ id: q10.id, text: q10.text, options: q10.options, difficulty: q10.difficulty || "medium" }));
  return pieces.map((piece, i) => {
    const content = piece.content;
    return {
      id: `${courseId}:${lesson.id}:${i}`,
      courseId,
      lessonId: lesson.id,
      title: lesson.title || piece.heading || "Lesson",
      courseTitle: courseTitle || "",
      owner,
      content,
      code: lesson.code || "",
      questions,
      vector: embed(`${lesson.title || ""} ${content}`)
    };
  });
}
function curriculumChunks(courseId) {
  const key = courseTrack[courseId] || "python";
  const track2 = tracks[key];
  if (!track2) return [];
  return [
    overviewChunk(courseId, track2),
    ...track2.lessons.flatMap((lesson) => lessonChunks(lesson, { courseId, courseTitle: track2.title, owner: "curriculum" }))
  ];
}
function allCourseChunks() {
  return Object.keys(tracks).flatMap((key) => curriculumChunks(key));
}
function uploadedChunks(courses2 = []) {
  return courses2.flatMap(
    (course) => (Array.isArray(course.lessons) ? course.lessons : []).flatMap(
      (lesson) => lessonChunks(
        {
          ...lesson,
          title: lesson.title || course.title || "Uploaded lesson",
          intro: lesson.intro || "",
          points: lesson.points || [],
          sourceText: lesson.sourceText || ""
        },
        { courseId: course.id, courseTitle: course.title || "Uploaded course", owner: "upload" }
      )
    )
  );
}
function lessonTitle(courseId, lessonId, ownCourses = []) {
  const course = ownCourses.find((c) => c.id === courseId);
  const own = course?.lessons?.find((l) => l.id === lessonId);
  if (own?.title) return own.title;
  const builtIn = findLesson(courseId, lessonId);
  if (builtIn?.title) return builtIn.title;
  return "";
}

// server/nlp/intentClassifier.js
var RULES = [
  {
    intent: "quiz",
    patterns: [/\bquiz me\b/, /\bquiz\b/, /\btest me\b/, /\bpractice question/, /\bgive me (a |some )?questions?/, /\bask me\b/, /\bmcq\b/, /\bmultiple choice\b/]
  },
  {
    intent: "check_answer",
    patterns: [/\bis (my|this) (answer|explanation) (correct|right)\b/, /\bcheck my (answer|work|explanation)\b/, /\bgrade my\b/, /\bdid i get\b/, /\bam i (right|correct)\b/, /\bis it correct\b/, /\bmy answer\b/]
  },
  {
    intent: "study_guidance",
    patterns: [/\bwhat should i (study|revise|learn|do|read)\b/, /\bwhat (next|to study|to revise)\b/, /\brecommend/, /\bweak(est)? (topic|concept|area|lesson)/, /\bstudy plan\b/, /\bwhere (should|do) i start\b/, /\brevise next\b/, /\bmy (progress|mastery)\b/]
  },
  {
    intent: "summarize",
    patterns: [/\bsummari[sz]e\b/, /\bsummary\b/, /\bkey (points|ideas)\b/, /\brecap\b/, /\bmain (idea|ideas|points)\b/, /\bin short\b/, /\bin brief\b/]
  },
  {
    intent: "example",
    patterns: [/\bexample\b/, /\bfor instance\b/, /\bshow me (how|a|an)\b/, /\bcode sample\b/, /\breal[- ]life\b/, /\bsample\b/, /\bdemo\b/]
  },
  {
    intent: "clarify",
    patterns: [/\bexplain (it |that )?again\b/, /\bexplain .+ again\b/, /\bsay (that|it) again\b/, /\brepeat\b/, /\bmore (detail|details|slowly)\b/, /\bsimpler?\b/, /\bsimple terms\b/, /\bdo not understand\b/, /\bdon't understand\b/, /\bconfused\b/, /\bstep by step\b/]
  },
  {
    intent: "define",
    patterns: [/\bwhat is\b/, /\bwhat are\b/, /\bwhat's\b/, /\bdefine\b/, /\bdefinition of\b/, /\bmeaning of\b/, /\bwhat does .+ mean\b/]
  },
  {
    intent: "explain",
    patterns: [/\bexplain\b/, /\bhow (does|do|is|are|to)\b/, /\bwhy\b/, /\bteach me\b/, /\bhelp me understand\b/, /\bwalk me through\b/, /\btell me about\b/]
  }
];
var INTENTS = [...RULES.map((r) => r.intent), "clarify"];
function classifyIntent(message) {
  const text = String(message || "").toLowerCase().trim();
  const scores = {};
  if (!text) return { intent: "clarify", confidence: 0, scores };
  for (const rule of RULES) {
    const hits = rule.patterns.filter((re) => re.test(text)).length;
    if (hits) scores[rule.intent] = hits;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return { intent: "clarify", confidence: 0, scores };
  const [topIntent, topScore] = ranked[0];
  const second = ranked[1] ? ranked[1][1] : 0;
  const margin = topScore / (topScore + second);
  const confidence = Math.round(Math.min(1, margin * (0.65 + 0.35 * Math.min(1, topScore / 2))) * 100) / 100;
  if (confidence < 0.4) return { intent: "clarify", confidence, scores };
  return { intent: topIntent, confidence, scores };
}
var LEADING_PHRASES = [
  /^\s*(hey|hi|hello|ok|okay|so)\s+mt[,!.\s]+/i,
  /^\s*(please|can you|could you|would you|help me( to)?)\s+/i,
  /^\s*(explain|define|summari[sz]e|describe|tell me about|teach me about|teach me|walk me through|clarify)\s+/i,
  /^\s*(what is|what are|what's|what does|what do|how does|how do|how is|how are|why is|why do|why does)\s+/i,
  /^\s*(give me|show me|tell me)\s+(an?|some)?\s*(example|examples|instance|code sample|sample)\s*(of|for|about)?\s*/i,
  /^\s*(quiz me|test me|ask me|practice)\s*(on|about|with)?\s*/i,
  /^\s*(again|it|that|this)\s+/i,
  /^\s*(a|an|the)\s+/i
];
function queryText(message) {
  let text = String(message || "").trim();
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const re of LEADING_PHRASES) {
      const next = text.replace(re, "");
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return text.replace(/[?!.]+$/g, "").replace(/\s+/g, " ").trim() || String(message || "").trim();
}

// server/nlp/retriever.js
var stemMatches = (a, b) => a === b || a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a));
function overlapOf(queryTerms, contentTerms, titleTerms) {
  let weighted = 0;
  let found = 0;
  for (const term of queryTerms) {
    const inContent = contentTerms.some((other) => stemMatches(term, other));
    const inTitle = titleTerms.some((other) => stemMatches(term, other));
    if (inContent && inTitle) {
      weighted += 1.1;
      found += 1;
    } else if (inTitle) {
      weighted += 1;
      found += 1;
    } else if (inContent) {
      weighted += 0.9;
      found += 1;
    }
  }
  return { ratio: queryTerms.length ? weighted / queryTerms.length : 0, hits: found };
}
function rankChunks(query, chunks = [], { topK = 4, minScore = 0.4, minOverlap = 0.5 } = {}) {
  const q10 = String(query || "").trim();
  if (!q10 || !Array.isArray(chunks) || !chunks.length) return [];
  const queryTerms = [...new Set(contentWords(q10))];
  if (!queryTerms.length) return [];
  const queryVector = embed(q10);
  if (!queryVector.some((v) => v !== 0)) return [];
  const scored = [];
  for (const chunk of chunks) {
    if (!chunk || !chunk.content) continue;
    const contentTerms = [...new Set(contentWords(chunk.content))];
    const titleTerms = [...new Set(contentWords(chunk.title || ""))];
    const { ratio: overlap, hits } = overlapOf(queryTerms, contentTerms, titleTerms);
    if (overlap < minOverlap && hits < 2) continue;
    const vector = Array.isArray(chunk.vector) ? chunk.vector : embed(`${chunk.title || ""} ${chunk.content}`);
    const score = 0.55 * cosine(queryVector, vector) + 0.9 * overlap;
    if (score >= minScore) scored.push({ ...chunk, score: Math.round(score * 1e3) / 1e3 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

// server/nlp/tutor.js
var CLASS_FRAME = {
  mastery: {
    lead: "Short answer.",
    tail: "Push further: apply this rule to a new case, then try the hard item in the lesson quiz.",
    suggestions: ["Quiz me on this", "Give me an example", "Summarize this lesson"]
  },
  impostor: {
    lead: "You already know part of this.",
    tail: "You recalled the idea correctly. Trust your first answer on the next check.",
    suggestions: ["Quiz me on this", "Explain it in smaller steps", "Give me an example"]
  },
  blindspot: {
    lead: "Check the common mix-up first.",
    tail: "Feeling sure is not proof. Check each claim against the rule above.",
    suggestions: ["Quiz me on this", "Explain it in smaller steps", "What should I revise next?"]
  },
  discovery: {
    lead: "Simple version.",
    tail: "Read it once more, then say the idea in one line of your own words.",
    suggestions: ["Give me an example", "Explain it again slowly", "Quiz me on this"]
  }
};
var frameFor = (classKey) => CLASS_FRAME[classKey] || CLASS_FRAME.discovery;
var SOURCE_LABEL = (chunk, currentCourseId = "") => {
  if (chunk.owner === "upload") return `your material \u201C${chunk.title}\u201D`;
  if (currentCourseId && chunk.courseId !== currentCourseId && chunk.courseTitle) {
    return `the ${chunk.courseTitle} lesson \u201C${chunk.title}\u201D`;
  }
  return `the lesson \u201C${chunk.title}\u201D`;
};
var STUDY_TAIL = {
  mastery: "Do the hard item first and skip what you already know.",
  impostor: "Start with one easy win to prove what you already know.",
  blindspot: "Check the common mix-up in each item before you answer.",
  discovery: "Start with the first lesson slowly, one step at a time."
};
var clip = (text, n = 260) => {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, "")}\u2026` : s;
};
function bestSentences(chunk, queryTerms, limit = 2) {
  const all3 = splitSentences(chunk.content);
  const sentences = all3.filter((s) => s.length >= 25);
  if (!sentences.length) return [clip(chunk.content)];
  const wanted = new Set(queryTerms);
  const rows = sentences.map((sentence, i) => ({
    sentence,
    i,
    hits: contentWords(sentence).filter((w) => wanted.has(w)).length
  }));
  const matched = rows.filter((r) => r.hits > 0);
  if (!matched.length) {
    return [clip(all3.slice(0, 2).join(" "))];
  }
  const picked = matched.sort((a, b) => b.hits - a.hits || b.sentence.length - a.sentence.length).slice(0, limit).sort((a, b) => a.i - b.i);
  return picked.map((r) => clip(r.sentence));
}
var sameTerm = (a, b) => a === b || a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a));
function readableTerms(text) {
  const out = /* @__PURE__ */ new Map();
  for (const word of tokenize(text)) {
    if (word.length <= 2 || STOP_WORDS.has(word)) continue;
    const key = stem(word);
    if (key.length <= 1 || STOP_WORDS.has(key)) continue;
    if (!out.has(key)) out.set(key, word);
  }
  return out;
}
var ANSWER_LEAD = [
  /^\s*(is|was)\s+(my|this|the)\s+(answer|explanation)\s+(correct|right|ok|okay)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*(check|grade|mark|review)\s+(my|this|the)\s+(answer|work|explanation)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*(did|do)\s+i\s+(get|got)?\s*(this|it)?\s*(right|correct)?\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*am\s+i\s+(right|correct)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*is\s+(it|this)\s+(correct|right)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*my\s+answer\s+(is\b)?\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*answer\s*[:\-\u2013\u2014]\s*/i
];
var ANSWER_TAIL = /\b(is\s+(my|this|the)\s+(answer|explanation)\s+(correct|right)|check\s+my\s+(answer|work|explanation)|am\s+i\s+(right|correct)|did\s+i\s+get\s+(it|this)?\s*right|is\s+(it|this)\s+(correct|right))\b[?.!\s]*$/i;
function extractAnswer(message) {
  let text = String(message || "").trim();
  const tail = text.search(ANSWER_TAIL);
  if (tail > 12) {
    text = text.slice(0, tail);
  } else {
    for (let pass = 0; pass < 2; pass += 1) {
      for (const re of ANSWER_LEAD) text = text.replace(re, "");
    }
  }
  return text.replace(/^[\s,;:\-\u2013\u2014]+|[\s,;:\-\u2013\u2014?!.]+$/g, "").replace(/\s+/g, " ").trim();
}
function compareWords(answer, sentence) {
  const mine = readableTerms(answer);
  const theirs = [...new Set(contentWords(sentence))];
  const terms = [...mine.keys()];
  if (!terms.length) return { overlap: 0, missing: [] };
  const missing = [];
  let found = 0;
  for (const term of terms) {
    if (theirs.some((other) => sameTerm(term, other))) found += 1;
    else missing.push(mine.get(term));
  }
  return { overlap: found / terms.length, missing };
}
var sourcesOf = (ranked) => {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of ranked) {
    const key = `${c.courseId}:${c.lessonId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ lessonId: c.lessonId, title: c.title, courseId: c.courseId, owner: c.owner, score: c.score });
    if (out.length >= 3) break;
  }
  return out;
};
function suggestionsFor(intent, classKey, top) {
  const frame = frameFor(classKey);
  const title = top?.title ? ` on ${clip(top.title, 40)}` : "";
  if (intent === "quiz") return ["Explain this idea", "Summarize this lesson", "What should I revise next?"];
  if (intent === "summarize") return [`Quiz me${title}`, "Give me an example", "Explain it again slowly"];
  if (intent === "example") return [`Explain this idea`, `Quiz me${title}`, "Summarize this lesson"];
  return frame.suggestions;
}
var noMatch = (intent, classKey, intentInfo, weakTopics = []) => {
  const frame = frameFor(classKey);
  return {
    reply: `${frame.lead} I could not find that topic in your current course or your uploaded material, so I will not guess. Try the exact term from your notes, open the lesson that covers it, or upload the material that has it.`,
    intent,
    confidence: intentInfo.confidence,
    grounded: false,
    sources: [],
    suggestions: weakTopics[0]?.title ? [`Explain ${weakTopics[0].title}`, "What should I revise next?"] : frame.suggestions
  };
};
function guidanceReply({ classKey, weakTopics = [], chunks = [], intentInfo, hasRecords = false }) {
  const frame = frameFor(classKey);
  const weak = weakTopics.filter((w) => w && w.title).slice(0, 3);
  if (!weak.length) {
    const why = hasRecords ? "Your mastery records point to lessons that are not in your current courses." : "You have no mastery records yet.";
    return {
      reply: `${frame.lead} ${why} Finish one lesson quiz and I will point to the topic that needs work first.`,
      intent: "study_guidance",
      confidence: intentInfo.confidence,
      grounded: true,
      sources: [],
      suggestions: ["What should I revise next?", "Quiz me on my current lesson", "Explain closures simply"]
    };
  }
  const [first, second, third] = weak;
  const parts = [`Your lowest mastery is \u201C${first.title}\u201D at ${first.mastery}%. Start there: read the lesson step by step, then take its quiz.`];
  if (second) parts.push(`Next, revise \u201C${second.title}\u201D (${second.mastery}%).`);
  if (third) parts.push(`Then check \u201C${third.title}\u201D (${third.mastery}%).`);
  parts.push(STUDY_TAIL[classKey] || STUDY_TAIL.discovery);
  const related = chunks.filter((c) => c.lessonId === first.lessonId).slice(0, 1);
  return {
    reply: `${frame.lead} ${parts.join(" ")}`,
    intent: "study_guidance",
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(related.map((c) => ({ ...c, score: 1 }))),
    suggestions: [`Explain ${first.title}`, `Quiz me on ${first.title}`, "What should I revise next?"]
  };
}
function quizReply({ ranked, frame, intentInfo, history = [] }) {
  const pool = [];
  ranked.forEach((chunk) => {
    ;
    (chunk.questions || []).forEach((q10) => pool.push({ ...q10, title: chunk.title, lessonId: chunk.lessonId, courseId: chunk.courseId }));
  });
  if (!pool.length) return null;
  const used = new Set((history || []).map((m) => String(m?.text || "")));
  const pick = pool.find((q10) => ![...used].some((t) => t.includes(q10.text))) || pool[0];
  const letters = ["A", "B", "C", "D", "E", "F"];
  const options = pick.options.map((o, i) => `${letters[i] || `${i + 1}.`}) ${clip(o, 90)}`).join("  ");
  return {
    reply: `${frame.lead} Practice question from \u201C${pick.title}\u201D: ${clip(pick.text, 240)}  ${options}  Answer it on your own first, then open the lesson quiz to check it.`,
    intent: "quiz",
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(ranked),
    suggestions: ["Explain this idea", "Summarize this lesson", "What should I revise next?"],
    quiz: {
      courseId: pick.courseId,
      lessonId: pick.lessonId,
      questionId: pick.id,
      lessonTitle: pick.title,
      text: pick.text,
      options: pick.options,
      difficulty: pick.difficulty
    }
  };
}
function overviewReply({ chunk, intent, classKey, intentInfo }) {
  const frame = frameFor(classKey);
  const titles = chunk.lessonTitles || [];
  const list = titles.slice(0, 8).map((t) => `\u201C${clip(t, 50)}\u201D`).join(", ");
  const more = titles.length > 8 ? ` and ${titles.length - 8} more` : "";
  const first = titles[0];
  return {
    reply: `${frame.lead} \u201C${chunk.title}\u201D is a full course here with ${titles.length} lessons: ${list}${more}. Name a lesson to start, for example \u201CExplain ${first}\u201D.`,
    intent,
    confidence: intentInfo.confidence,
    grounded: true,
    sources: [],
    suggestions: first ? [`Explain ${first}`, `Quiz me on ${first}`, "What should I revise next?"] : frame.suggestions
  };
}
function tutorReply({ message, history = [], classKey = "discovery", chunks = [], weakTopics = [], hasRecords = false, currentCourseId = "" } = {}) {
  const frame = frameFor(classKey);
  const intentInfo = classifyIntent(message);
  let intent = intentInfo.intent;
  const query = queryText(message);
  if (intent === "check_answer") {
    const answer = extractAnswer(message);
    if ([...readableTerms(answer)].length < 2) {
      return {
        reply: `${frame.lead} Put your answer in the same message and I will compare it with the lesson text. For example: \u201CCheck my answer: a closure keeps a reference to the variable.\u201D`,
        intent: "check_answer",
        confidence: intentInfo.confidence,
        grounded: false,
        sources: [],
        suggestions: frame.suggestions
      };
    }
    const ranked2 = rankChunks(answer, chunks, { topK: 2 });
    if (!ranked2.length) {
      return {
        reply: `${frame.lead} I only answer from your course material right now, and I could not find this topic there.`,
        intent: "check_answer",
        confidence: intentInfo.confidence,
        grounded: false,
        sources: [],
        suggestions: frame.suggestions
      };
    }
    const top2 = ranked2[0];
    const label = SOURCE_LABEL(top2, currentCourseId);
    const sentences = splitSentences(top2.content).filter((s) => contentWords(s).length >= 3);
    let best = null;
    for (const sentence of sentences) {
      const row = compareWords(answer, sentence);
      if (!best || row.overlap > best.overlap) best = { ...row, sentence };
    }
    if (!best) {
      return {
        reply: `${frame.lead} ${label} has no sentence to compare with. Open the lesson and read the rule before you answer.`,
        intent: "check_answer",
        confidence: intentInfo.confidence,
        grounded: true,
        sources: sourcesOf(ranked2),
        suggestions: frame.suggestions
      };
    }
    const percent = Math.round(best.overlap * 100);
    let verdict;
    if (best.overlap >= 0.6) {
      verdict = `Your answer uses ${percent}% of the key words from this lesson. Check that your meaning matches the sentence.`;
    } else if (best.overlap >= 0.3) {
      const missing = best.missing.slice(0, 3).join(", ");
      verdict = `Your answer shares ${percent}% of its key words with this lesson.${missing ? ` Missing: ${missing}.` : ""} Check your meaning against the sentence.`;
    } else {
      verdict = "Your answer shares few key words with this lesson. Read the sentence and compare it with your answer.";
    }
    const quote = `From ${label}: \u201C${clip(best.sentence, 260)}\u201D`;
    return {
      reply: `${frame.lead} ${verdict} ${quote} This is a word check, not a full grade.`,
      intent: "check_answer",
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked2),
      suggestions: frame.suggestions
    };
  }
  if (intent === "study_guidance") return guidanceReply({ classKey, weakTopics, chunks, intentInfo, hasRecords });
  const ranked = rankChunks(query, chunks, { topK: intent === "summarize" ? 3 : 4 });
  if (!ranked.length) return noMatch(intent, classKey, intentInfo, weakTopics);
  if (intent === "quiz") {
    const quiz = quizReply({ ranked, frame, intentInfo, history });
    if (quiz) return quiz;
    intent = "explain";
  }
  const top = ranked[0];
  const terms = contentWords(query);
  if (top.overview) return overviewReply({ chunk: top, intent, classKey, intentInfo });
  if (intent === "summarize") {
    const points = ranked.map((chunk) => bestSentences(chunk, terms, 1)[0]).filter(Boolean).slice(0, 3);
    const body2 = points.map((p, i) => `${i + 1}) ${p}`).join(" ");
    return {
      reply: `${frame.lead} Key points from ${SOURCE_LABEL(top, currentCourseId)}${ranked.length > 1 ? " and related lessons" : ""}: ${body2}`,
      intent: "summarize",
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked),
      suggestions: suggestionsFor("summarize", classKey, top)
    };
  }
  if (intent === "example") {
    const examples = [];
    for (const chunk of ranked) {
      const sentences = splitSentences(chunk.content).filter((s) => /\b(example|for instance|such as|suppose|imagine|e\.g\.|for example)\b/i.test(s));
      examples.push(...sentences.slice(0, 1));
      if (examples.length >= 2) break;
    }
    const code = ranked.map((c) => c.code).find(Boolean);
    if (examples.length || code) {
      const quote = examples.length ? `Examples from ${SOURCE_LABEL(top, currentCourseId)}: ${examples.map((e) => `\u201C${clip(e)}\u201D`).join(" ")}` : `Example from ${SOURCE_LABEL(top, currentCourseId)}:`;
      const codePart = code ? ` Code: ${clip(code, 220)}` : "";
      return {
        reply: `${frame.lead} ${quote}${codePart} ${frame.tail}`,
        intent: "example",
        confidence: intentInfo.confidence,
        grounded: true,
        sources: sourcesOf(ranked),
        suggestions: suggestionsFor("example", classKey, top)
      };
    }
    const body2 = bestSentences(top, terms, 2).join(" ");
    return {
      reply: `${frame.lead} ${SOURCE_LABEL(top, currentCourseId)} has no example sentence for this topic. Here is the rule it gives: \u201C${body2}\u201D ${frame.tail}`,
      intent: "example",
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked),
      suggestions: suggestionsFor("example", classKey, top)
    };
  }
  const limit = intent === "clarify" ? 3 : 2;
  const picked = bestSentences(top, terms, limit);
  const body = picked.join(" ");
  const steps = intent === "clarify" && picked.length > 1 ? ` In smaller steps: ${picked.map((s, i) => `${i + 1}) ${s}`).join(" ")}` : "";
  const reply = `${frame.lead} From ${SOURCE_LABEL(top, currentCourseId)}: \u201C${body}\u201D${steps} ${frame.tail}`;
  return {
    reply: reply.replace(/\s+/g, " ").trim(),
    intent,
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(ranked),
    suggestions: suggestionsFor(intent, classKey, top)
  };
}

// server/nlp/chat.js
var MAX_MESSAGE_CHARS = 1e3;
var MAX_UPLOADED_COURSES = 5;
function parseChatBody(body) {
  const message = cleanText(body?.message || "").slice(0, MAX_MESSAGE_CHARS);
  const courseId = String(body?.courseId || "").trim().slice(0, 60);
  const history = (Array.isArray(body?.history) ? body.history : []).slice(-10).map((m) => ({
    from: String(m?.from || "me").slice(0, 8),
    text: cleanText(m?.text || "").slice(0, 500)
  }));
  return { message, courseId, history };
}
function ownCoursesFromRows(rows = []) {
  return rows.map((row) => {
    let lessons = [];
    try {
      const payload = JSON.parse(row.payload);
      lessons = Array.isArray(payload) ? payload : [];
    } catch {
      lessons = [];
    }
    return { id: row.id, title: row.title, lessons };
  });
}
function prepareChat({ courseId = "", ownCourses = [], masteryRows = [] } = {}) {
  const own = ownCourses.slice(0, MAX_UPLOADED_COURSES);
  let chosen = String(courseId || "");
  if (chosen.startsWith("up-") && !own.some((c) => c.id === chosen)) {
    return { error: "Course not found.", status: 404 };
  }
  if (!chosen) {
    const weakCourse = String(masteryRows[0]?.skill || "").split(":")[0];
    const usable = weakCourse && (!weakCourse.startsWith("up-") || own.some((c) => c.id === weakCourse));
    chosen = usable ? weakCourse : own[0]?.id || "python";
  }
  const weakTopics = masteryRows.slice(0, 3).map((row) => {
    const [cid, lid] = String(row.skill || "").split(":");
    return {
      courseId: cid,
      lessonId: lid,
      title: lessonTitle(cid, lid, own),
      mastery: Math.round((Number(row.value) || 0) * 100)
    };
  }).filter((w) => w.title);
  if (chosen.startsWith("up-")) {
    const mine = own.find((c) => c.id === chosen);
    return { courseId: chosen, chunks: uploadedChunks([mine]), weakTopics };
  }
  const others = own.filter((c) => c.id !== chosen);
  return { courseId: chosen, chunks: [...curriculumChunks(chosen), ...uploadedChunks(others)], weakTopics };
}
function answerChat({ message, courseId, history, classKey, ownCourses = [], masteryRows = [] }) {
  const context = prepareChat({ courseId, ownCourses, masteryRows });
  if (context.error) return context;
  const base = {
    message,
    history,
    classKey: classKey || "discovery",
    weakTopics: context.weakTopics,
    hasRecords: Array.isArray(masteryRows) && masteryRows.length > 0,
    currentCourseId: context.courseId
  };
  let result = tutorReply({ ...base, chunks: context.chunks });
  if (!result.grounded) {
    const seen = /* @__PURE__ */ new Set();
    const wide = [
      ...context.chunks,
      ...allCourseChunks(),
      ...uploadedChunks(ownCourses.slice(0, MAX_UPLOADED_COURSES))
    ].filter((c) => seen.has(c.id) ? false : (seen.add(c.id), true));
    const retry = tutorReply({ ...base, chunks: wide });
    if (retry.grounded) result = retry;
  }
  return { ...result, courseId: context.courseId };
}
function createRateLimiter({ limit = 30, windowMs = 6e4 } = {}) {
  const hits = /* @__PURE__ */ new Map();
  return function allow(userId, nowMs = Date.now()) {
    if (hits.size > 5e3) hits.clear();
    const key = String(userId);
    const list = (hits.get(key) || []).filter((t) => nowMs - t < windowMs);
    if (list.length >= limit) {
      hits.set(key, list);
      return false;
    }
    list.push(nowMs);
    hits.set(key, list);
    return true;
  };
}

// server/nlp/search.js
var clip2 = (text, n = 140) => {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, "")}\u2026` : s;
};
var sharesWord = (a, b) => a === b || a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a));
function snippetOf(chunk, queryTerms) {
  const sentences = splitSentences(chunk.content);
  if (!sentences.length) return clip2(chunk.content);
  let best = { sentence: sentences[0], hits: 0 };
  for (const sentence of sentences) {
    const words2 = contentWords(sentence);
    const hits = queryTerms.filter((t) => words2.some((w) => sharesWord(t, w))).length;
    if (hits > best.hits) best = { sentence, hits };
  }
  return clip2(best.sentence);
}
function searchLibrary(query, chunks = [], { limit = 8 } = {}) {
  const raw = String(query || "").trim().slice(0, 200);
  if (raw.length < 2 || !Array.isArray(chunks) || !chunks.length) return [];
  const q10 = queryText(raw);
  const ranked = rankChunks(q10, chunks, { topK: limit * 2 });
  const queryTerms = [...new Set(contentWords(q10))];
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const chunk of ranked) {
    const key = chunk.overview ? `course:${chunk.courseId}` : `${chunk.courseId}:${chunk.lessonId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (chunk.overview) {
      results.push({
        kind: "course",
        courseId: chunk.courseId,
        lessonId: "",
        title: chunk.title,
        courseTitle: chunk.courseTitle || chunk.title,
        snippet: `Course with ${(chunk.lessonTitles || []).length} lessons`,
        owner: "curriculum",
        score: chunk.score
      });
    } else {
      results.push({
        kind: "lesson",
        courseId: chunk.courseId,
        lessonId: chunk.lessonId,
        title: chunk.title,
        courseTitle: chunk.courseTitle || (chunk.owner === "upload" ? "Uploaded course" : ""),
        snippet: snippetOf(chunk, queryTerms),
        owner: chunk.owner,
        score: chunk.score
      });
    }
    if (results.length >= limit) break;
  }
  return results;
}

// worker/app.js
var VALID_CLASSES = /* @__PURE__ */ new Set(["mastery", "impostor", "blindspot", "discovery"]);
var modeOf = (url, user) => {
  const m = String(url.searchParams.get("mode") || url.searchParams.get("class") || "").toLowerCase();
  return VALID_CLASSES.has(m) ? m : user?.class_key || "discovery";
};
var searchCache = /* @__PURE__ */ new Map();
var json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
var fail = (status, error) => json({ error }, status);
var doneLessons = async (userId) => {
  const rows = await all("SELECT lesson_id, best_score, done FROM lesson_progress WHERE user_id = ?", userId);
  const map = {};
  rows.forEach((r) => {
    map[r.lesson_id] = { done: !!r.done, score: r.best_score };
  });
  return map;
};
var progressOf2 = (lessons, done) => {
  if (!lessons.length) return 0;
  const finished = lessons.filter((l) => done[l.id]?.done).length;
  return Math.round(finished / lessons.length * 100);
};
var courseProgress = async (userId, courseId) => progressOf2(await lessonsForUser(userId, courseId), await doneLessons(userId));
var courseBadges2 = async (userId, courseId) => {
  const done = await doneLessons(userId);
  const scores = {};
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score;
  });
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done));
  return courseBadges({ lessons: await lessonsForUser(userId, courseId) }, doneSet, scores);
};
var STOP_WORDS2 = /* @__PURE__ */ new Set(["because", "between", "through", "without", "another", "however", "therefore", "something", "different", "example", "examples", "usually", "learning", "learners", "should", "would", "could", "their", "there", "these", "those", "which", "while", "where", "about", "above", "after", "before", "being", "under", "other", "every", "always", "never", "often", "first", "second", "called", "using", "makes", "points", "keeps", "runs", "needs", "gives", "calls", "uses", "stops", "turns", "shows", "starts", "adds", "takes", "puts", "builds", "repeats", "copies", "means", "comes", "changes", "sends", "works", "controls", "stores", "raises", "handles", "checks", "gets", "sets", "with", "that", "when", "from", "into", "each", "once", "only", "same", "back", "line", "many", "work", "small", "case", "full", "short", "need", "whole", "wrong", "than", "high", "what", "must", "your", "them", "then", "this", "have", "does", "will", "also", "just", "more", "most", "some", "such", "very", "well", "even", "here", "both", "they", "were", "been", "over", "name", "value", "values", "item", "items"]);
var glossaryFor = (lesson) => {
  const sentences = (lesson?.intro ? [lesson.intro] : []).concat(lesson?.points || []);
  const text = sentences.join(" ");
  const words2 = text.replace(/[^A-Za-z\s-]/g, " ").split(/\s+/).filter(Boolean);
  const counts = /* @__PURE__ */ new Map();
  words2.forEach((raw) => {
    const w = raw.replace(/^-|-$/g, "").toLowerCase();
    if (w.length < 4 || STOP_WORDS2.has(w)) return;
    counts.set(w, (counts.get(w) || 0) + 1);
  });
  const byFreq = (a, b) => b[1] - a[1] || b[0].length - a[0].length;
  const entries = [...counts.entries()];
  const known = entries.filter(([w]) => hasDefinition(w)).sort(byFreq);
  const rest = entries.filter(([w]) => !hasDefinition(w)).sort(byFreq);
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const add2 = (term) => {
    const sentence = defineTerm(term, sentences);
    const key = sentence.toLowerCase();
    if (!sentence || seen.has(key)) return;
    seen.add(key);
    out.push({ term, sentence });
  };
  known.forEach(([term]) => {
    if (out.length < 6) add2(term);
  });
  if (out.length < 4) rest.forEach(([term]) => {
    if (out.length < 4) add2(term);
  });
  return out;
};
var GLOSSARY_LEAD = { mastery: "Rule", impostor: "You already know this", blindspot: "Common mix-up", discovery: "Simple idea" };
var GLOSSARY_USE = { mastery: "Apply this rule in", impostor: "Use what you know in", blindspot: "Watch the trap in", discovery: "You will see it in" };
var glossaryForClass = (classKey, glossary, bank) => (glossary || []).map((g) => {
  const term = String(g.term || "");
  let q10 = null;
  if (term) {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    q10 = (bank || []).find((qq) => re.test(`${qq.text || ""} ${(qq.options || []).join(" ")} ${qq.explanation || ""}`));
  }
  const lead = GLOSSARY_LEAD[classKey] || "Meaning";
  const raw = String(g.sentence || "");
  const sentence = raw.toLowerCase().startsWith(`${lead.toLowerCase()}:`) ? raw : `${lead}: ${raw}`;
  return {
    ...g,
    sentence,
    use: q10 && q10.text ? `${GLOSSARY_USE[classKey] || "Use it"} in: \u201C${String(q10.text).trim()}\u201D` : ""
  };
});
var studyOf = (lessons, classKey, guideFor) => lessons.map((l) => {
  const guide = guideFor ? guideFor(l) : null;
  return {
    id: l.id,
    title: l.title,
    level: l.level,
    minutes: l.minutes,
    intro: guide ? guide.intro : l.intro,
    points: guide ? guide.points : l.points,
    code: l.code || "",
    questionCount: guide ? lessonQuestions(l, classKey).length : l.questions.length
  };
});
var lessonOf = async (userId, courseId, lessonId) => (await lessonsForUser(userId, courseId)).find((l) => l.id === lessonId) || null;
var questionCache = /* @__PURE__ */ new Map();
var MAX_CACHE = 200;
var lessonQuestions = (lesson, classKey) => {
  if (!lesson.sourceText) return prepareQuestions(classKey, lesson.questions || []);
  const key = `${lesson.id}:${classKey}`;
  const hit = questionCache.get(key);
  if (hit) return hit;
  const m = String(lesson.id).match(/^up(\d+)-l(\d+)$/);
  const uploadId = m ? Number(m[1]) : 0;
  const lessonNo = m ? Number(m[2]) : 1;
  const rebuilt = buildQuestionsForSection(lesson.sourceText, uploadId, lessonNo, classKey);
  const source = rebuilt && rebuilt.length ? rebuilt : lesson.questions || [];
  const bank = prepareQuestions(classKey, source);
  if (questionCache.size >= MAX_CACHE) questionCache.clear();
  questionCache.set(key, bank);
  return bank;
};
var courseCard = (c, done) => ({
  id: c.id,
  title: c.title,
  desc: c.desc,
  category: c.category,
  level: c.level,
  modules: c.modules,
  rating: c.rating,
  learners: c.learners,
  accent: c.accent,
  icon: c.icon,
  custom: !!c.custom,
  track: c.custom ? "your material" : courseTrack[c.id] || "python",
  progress: progressOf2(c.lessons, done),
  lessonCount: c.lessons.length,
  questionCount: c.lessons.reduce((s, l) => s + l.questions.length, 0)
});
var rewardState = async (userId, levelBefore) => {
  const user = publicUser(await refreshUser(userId));
  const { fresh } = await syncBadges(userId, user, user.streak || 0);
  const after = publicUser(await refreshUser(userId));
  return { fresh, user: after, levelUp: after.level > levelBefore ? after.level : 0 };
};
var userStats = async (userId) => {
  const rows = await all("SELECT correct, confidence, seconds, zone FROM answers WHERE user_id = ?", userId);
  const attempts = await all("SELECT score, total, confidence, zone FROM attempts WHERE user_id = ?", userId);
  const total = rows.length + attempts.reduce((s, a) => s + (a.total || 0), 0);
  const correct = rows.filter((r) => r.correct).length + attempts.reduce((s, a) => s + (a.score || 0), 0);
  const confSum = rows.reduce((s, r) => s + r.confidence * 20, 0) + attempts.reduce((s, a) => s + (a.confidence || 0) * (a.total || 0), 0);
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 };
  rows.forEach((r) => zones[r.zone] += 1);
  attempts.forEach((a) => {
    if (a.zone) zones[a.zone] += 0;
  });
  const accuracy = total ? Math.round(correct / total * 100) : 0;
  const confidence = total ? Math.round(confSum / total) : 0;
  const lessonsDone = (await one("SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ? AND done = 1", userId)).n;
  return { total, correct, accuracy, confidence, calibration: Math.abs(accuracy - confidence), zones, lessonsDone, quizzes: attempts.length };
};
var streakOf = async (userId) => {
  const rows = await all(
    `SELECT substr(created_at, 1, 10) d FROM answers WHERE user_id = ?
     UNION SELECT substr(created_at, 1, 10) FROM attempts WHERE user_id = ?
     UNION SELECT substr(created_at, 1, 10) FROM events WHERE user_id = ?`,
    userId,
    userId,
    userId
  );
  const days = new Set(rows.map((r) => r.d));
  if (!days.size) return 0;
  let streak = 0;
  const d = /* @__PURE__ */ new Date();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  if (!days.has(iso(d))) d.setDate(d.getDate() - 1);
  while (days.has(iso(d))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
};
var refreshUser = async (userId) => {
  const u = await one("SELECT * FROM users WHERE id = ?", userId);
  const streak = await streakOf(userId);
  const level = levelFromXp(u.xp);
  if (u.streak !== streak || u.level !== level) {
    await run("UPDATE users SET streak = ?, level = ? WHERE id = ?", streak, level, userId);
    return one("SELECT * FROM users WHERE id = ?", userId);
  }
  return u;
};
var questionIndex = new Map(
  Object.values(tracks).flatMap((t) => t.lessons).flatMap((l) => l.questions).map((q10) => [q10.id, q10])
);
var findQuestionById = (id) => questionIndex.get(id) || null;
var assessmentConfig = {
  detection: { title: "Class Detection", minutes: 10, qCount: 10, timer: "global" },
  confirmation: { title: "Class Confirmation", minutes: 12, qCount: 8, timer: "perq" },
  reign: { title: "Total Reign", minutes: 9, qCount: 6, timer: "perq" },
  module: { title: "Module Assessment", minutes: 20, qCount: 8, timer: "global" }
};
var MAX_ATTEMPTS = 3;
var emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
var routes = [];
var add = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:([A-Za-z]+)/g, (_, k) => {
    keys.push(k);
    return "([^/]+)";
  }) + "$");
  routes.push({ method, re, keys, handler, auth: opts.auth !== false });
};
add("POST", "/api/auth/signup", async ({ body }) => {
  const name = String(body?.name || "").trim();
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (name.length < 2) return fail(400, "Enter your name.");
  if (!emailOk(email)) return fail(400, "Enter a valid email address.");
  if (password.length < 6) return fail(400, "Use a password of 6 or more characters.");
  if (await one("SELECT id FROM users WHERE email = ?", email)) return fail(409, "This email already has an account. Sign in instead.");
  const { hash, salt } = await hashPassword(password);
  const info = await run(
    "INSERT INTO users (name, email, pass_hash, salt, class_key, xp, level, created_at) VALUES (?,?,?,?,?,?,?,?)",
    name,
    email,
    hash,
    salt,
    "discovery",
    0,
    1,
    now()
  );
  const userId = Number(info.lastInsertRowid);
  await addEvent(userId, "user", "Account created", "Take the detection quiz to find your class.", "#4f46e5");
  const token = await createSession(userId);
  return json({ token, user: publicUser(await refreshUser(userId)), newUser: true });
}, { auth: false });
add("POST", "/api/auth/login", async ({ body }) => {
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const user = await one("SELECT * FROM users WHERE email = ?", email);
  if (!user || !await verifyPassword(password, user.salt, user.pass_hash)) {
    return fail(401, "Email or password is not correct.");
  }
  const token = await createSession(user.id);
  return json({ token, user: publicUser(await refreshUser(user.id)) });
}, { auth: false });
add("GET", "/api/auth/me", async ({ user }) => json({ user: publicUser(await refreshUser(user.id)) }));
add("POST", "/api/auth/logout", async ({ request, user }) => {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  await run("DELETE FROM sessions WHERE token = ?", token);
  return json({ ok: true });
});
add("GET", "/api/courses", async ({ user }) => {
  const done = await doneLessons(user.id);
  const list = await userCourses(user.id);
  return json({ courses: list.map((c) => courseCard(c, done)) });
});
add("GET", "/api/courses/:id", async ({ user, params, url }) => {
  const found = (await userCourses(user.id)).find((c) => c.id === params.id);
  if (!found) return fail(404, "Course not found.");
  const lessons = found.lessons;
  const done = await doneLessons(user.id);
  const classKey = modeOf(url, user);
  const plan = classPlan(classKey);
  const algorithm = algorithmFor(classKey);
  const masteryMap = {};
  const masteryPct = {};
  for (const l of lessons) {
    const v = await masteryOf(user.id, `${found.id}:${l.id}`);
    masteryMap[l.id] = v;
    masteryPct[l.id] = Math.round(v * 100);
  }
  return json({
    plan,
    path: buildPath({ algorithm, lessons, mastery: masteryMap, done }),
    course: { ...courseCard(found, done), desc: found.desc },
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      minutes: l.minutes,
      done: !!done[l.id]?.done,
      bestScore: done[l.id]?.score || 0,
      questions: l.questions.length,
      mastery: masteryPct[l.id]
    })),
    study: studyOf(lessons, classKey, (l) => studyPlan(classKey, l)),
    badges: await courseBadges2(user.id, found.id),
    bookmarked: !!await one("SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?", user.id, found.id)
  });
});
add("GET", "/api/courses/:id/lessons/:lessonId", async ({ user, params, url }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId);
  if (!lesson) return fail(404, "Lesson not found.");
  const progress = await one("SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?", user.id, lesson.id);
  const note = await one("SELECT body FROM notes WHERE user_id = ? AND lesson_id = ?", user.id, lesson.id);
  const classKey = modeOf(url, user);
  const plan = classPlan(classKey);
  const bank = lessonQuestions(lesson, classKey);
  const guide = studyPlan(classKey, lesson, bank);
  const glossary = glossaryForClass(classKey, lesson.glossary || glossaryFor(lesson), bank);
  const youtubeQuery = lesson.youtubeQuery || encodeURIComponent(`${lesson.title} tutorial`);
  return json({
    lesson: {
      id: lesson.id,
      title: lesson.title,
      minutes: lesson.minutes,
      intro: guide.intro,
      points: guide.points,
      guide: { label: guide.label, focus: guide.focus, steps: guide.steps, watchOut: guide.watchOut, questions: guide.questions || [], strategy: guide.strategy || {} },
      code: lesson.code,
      glossary,
      youtubeQuery,
      questions: bank.map((qq) => ({
        id: qq.id,
        text: qq.text,
        options: qq.options,
        difficulty: qq.difficulty,
        style: qq.style || plan.questionStyle,
        brief: qq.brief || "",
        hint: qq.hint || "",
        trap: !!qq.trap,
        challenge: !!qq.challenge
      }))
    },
    progress: progress ? { done: !!progress.done, bestScore: progress.best_score, attempts: progress.attempts } : null,
    mastery: Math.round(await masteryOf(user.id, `${params.id}:${lesson.id}`) * 100),
    note: note?.body || "",
    plan
  });
});
add("POST", "/api/courses/:id/lessons/:lessonId/answer", async ({ user, params, body }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId);
  if (!lesson) return fail(404, "Lesson not found.");
  const mode = VALID_CLASSES.has(String(body?.mode)) ? String(body.mode) : user.class_key;
  const question = lessonQuestions(lesson, mode).find((x) => x.id === body?.questionId);
  if (!question) return fail(404, "Question not found.");
  const choice = Number(body?.choice);
  const confidence = Math.min(5, Math.max(1, Number(body?.confidence) || 3));
  const seconds = Math.max(1, Math.round(Number(body?.seconds) || 1));
  const correct = choice === question.answer;
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty));
  const zone = zoneFor(correct, conf);
  await run(
    "INSERT INTO answers (user_id, course_id, lesson_id, question_id, choice, correct, confidence, seconds, zone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    user.id,
    params.id,
    lesson.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone,
    now()
  );
  const mastery = await updateMastery(user.id, `${params.id}:${lesson.id}`, correct);
  const xp = correct ? 8 : 2;
  const levelBefore = (await one("SELECT level FROM users WHERE id = ?", user.id)).level;
  await run("UPDATE users SET xp = xp + ? WHERE id = ?", xp, user.id);
  const rewards = await rewardState(user.id, levelBefore);
  return json({
    correct,
    correctIndex: question.answer,
    explanation: explanationFor(mode, question, choice),
    zone,
    confidence: Math.round(conf * 100),
    mastery: Math.round(mastery * 100),
    xp,
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp
  });
});
add("POST", "/api/courses/:id/lessons/:lessonId/finish", async ({ user, params, body }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId);
  if (!lesson) return fail(404, "Lesson not found.");
  const mode = VALID_CLASSES.has(String(body?.mode)) ? String(body.mode) : user.class_key || "discovery";
  const bank = lessonQuestions(lesson, mode);
  const bankIds = new Set(bank.map((q10) => q10.id));
  const rows = (await all(
    `SELECT question_id, correct, confidence FROM answers
       WHERE user_id = ? AND lesson_id = ?
         AND id IN (SELECT MAX(id) FROM answers WHERE user_id = ? AND lesson_id = ? GROUP BY question_id)`,
    user.id,
    lesson.id,
    user.id,
    lesson.id
  )).filter((r) => bankIds.has(r.question_id));
  const total = bank.length || 1;
  const score = Math.round(Math.min(total, rows.filter((r) => r.correct).length) / total * 100);
  const existing = await one("SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?", user.id, lesson.id);
  const best = Math.max(score, existing?.best_score || 0);
  const levelBefore = (await one("SELECT level FROM users WHERE id = ?", user.id)).level;
  await run(
    `INSERT INTO lesson_progress (user_id, course_id, lesson_id, done, best_score, attempts, seconds, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET
       course_id = excluded.course_id, done = 1, best_score = excluded.best_score,
       attempts = lesson_progress.attempts + 1,
       seconds = lesson_progress.seconds + excluded.seconds, updated_at = excluded.updated_at`,
    user.id,
    params.id,
    lesson.id,
    1,
    best,
    1,
    Math.max(1, Math.round(Number(body?.seconds) || 0)),
    now()
  );
  await run("UPDATE users SET xp = xp + ? WHERE id = ?", 10 + (score === 100 ? 10 : 0), user.id);
  await addEvent(user.id, "lesson", `Completed ${lesson.title}`, `${score}% \xB7 ${params.id}`, "#7c5cfc");
  const rewards = await rewardState(user.id, levelBefore);
  return json({
    score,
    total,
    correct: rows.filter((r) => r.correct).length,
    courseProgress: await courseProgress(user.id, params.id),
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp
  });
});
add("GET", "/api/assessments/:kind/status", async ({ user, params }) => {
  const kind = assessmentConfig[params.kind] ? params.kind : "detection";
  const used = (await one("SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?", user.id, kind)).c;
  return json({ kind, used, left: Math.max(0, MAX_ATTEMPTS - used), max: MAX_ATTEMPTS });
});
add("POST", "/api/assessments/:kind/start", async ({ user, params }) => {
  const kind = assessmentConfig[params.kind] ? params.kind : "detection";
  const cfg = assessmentConfig[kind];
  const used = (await one("SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?", user.id, kind)).c;
  if (used >= MAX_ATTEMPTS) return fail(403, `You have used all ${MAX_ATTEMPTS} attempts for this quiz.`);
  const questions = pickQuestions(kind, cfg.qCount);
  const info = await run("INSERT INTO attempts (user_id, kind, title, total, created_at) VALUES (?,?,?,?,?)", user.id, kind, cfg.title, questions.length, now());
  const attemptId = Number(info.lastInsertRowid);
  return json({
    attemptId,
    kind,
    title: cfg.title,
    minutes: cfg.minutes,
    timer: cfg.timer,
    attemptsUsed: used + 1,
    attemptsLeft: Math.max(0, MAX_ATTEMPTS - (used + 1)),
    questions: questions.map((qq) => ({ id: qq.id, text: qq.text, options: qq.options, difficulty: qq.difficulty }))
  });
});
add("POST", "/api/assessments/:attemptId/answer", async ({ user, params, body }) => {
  const attempt = await one("SELECT * FROM attempts WHERE id = ? AND user_id = ?", Number(params.attemptId), user.id);
  if (!attempt) return fail(404, "Attempt not found.");
  const question = findQuestionById(body?.questionId);
  if (!question) return fail(404, "Question not found.");
  const choice = Number(body?.choice);
  const confidence = Math.min(5, Math.max(1, Number(body?.confidence) || 3));
  const seconds = Math.max(1, Math.round(Number(body?.seconds) || 1));
  const correct = choice === question.answer;
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty));
  const zone = zoneFor(correct, conf);
  await run("DELETE FROM attempt_items WHERE attempt_id = ? AND question_id = ?", attempt.id, question.id);
  await run(
    "INSERT INTO attempt_items (attempt_id, question_id, choice, correct, confidence, seconds, zone) VALUES (?,?,?,?,?,?,?)",
    attempt.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone
  );
  return json({ saved: true });
});
add("POST", "/api/assessments/:attemptId/submit", async ({ user, params, body }) => {
  const attempt = await one("SELECT * FROM attempts WHERE id = ? AND user_id = ?", Number(params.attemptId), user.id);
  if (!attempt) return fail(404, "Attempt not found.");
  const items = await all("SELECT * FROM attempt_items WHERE attempt_id = ?", attempt.id);
  if (!items.length) return fail(400, "Answer at least one question first.");
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 };
  let correct = 0;
  let confSum = 0;
  let timeSum = 0;
  let expSum = 0;
  const rows = items.map((item) => {
    const question = findQuestionById(item.question_id);
    const exp = expectedSeconds(question?.difficulty || "medium");
    const conf = confidenceScore(item.confidence, item.seconds, exp);
    zones[item.zone] += 1;
    correct += item.correct;
    confSum += conf;
    timeSum += item.seconds;
    expSum += exp;
    return {
      id: item.question_id,
      text: question?.text || "",
      options: question?.options || [],
      explanation: question ? explanationFor(user.class_key || "discovery", question, item.choice) : "",
      correctIndex: question?.answer ?? null,
      choice: item.choice,
      isCorrect: !!item.correct,
      confidence: Math.round(conf * 100),
      reported: item.confidence,
      seconds: item.seconds,
      expected: exp,
      zone: item.zone,
      difficulty: question?.difficulty || "medium"
    };
  });
  const answered = items.length;
  const total = Math.max(answered, attempt.total || answered);
  const zone = classFromZones(zones);
  const accuracy = Math.round(correct / total * 100);
  const avgConf = Math.round(confSum / answered * 100);
  const strikes = Math.min(3, Math.max(0, Number(body?.strikes) || 0));
  await run(
    "UPDATE attempts SET score = ?, total = ?, confidence = ?, zone = ?, strikes = ? WHERE id = ?",
    correct,
    total,
    avgConf,
    zone,
    strikes,
    attempt.id
  );
  const levelBefore = (await one("SELECT level FROM users WHERE id = ?", user.id)).level;
  await run("UPDATE users SET xp = xp + ?, class_key = ? WHERE id = ?", correct * 12 + 20, zone, user.id);
  if (attempt.kind === "detection") await run("UPDATE users SET detection_done = 1 WHERE id = ?", user.id);
  await addEvent(user.id, "quiz", `${attempt.title} submitted`, `${accuracy}% \xB7 ${zone} class`, "#8b5cf6");
  const rewards = await rewardState(user.id, levelBefore);
  return json({
    attemptId: attempt.id,
    kind: attempt.kind,
    title: attempt.title,
    rows,
    correct,
    total,
    accuracy,
    avgConf,
    avgTime: Math.round(timeSum / answered),
    avgExpected: Math.round(expSum / answered),
    answered,
    zones,
    zone,
    strikes,
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp
  });
});
add("GET", "/api/me/overview", async ({ user }) => {
  const fresh = publicUser(await refreshUser(user.id));
  const stats = await userStats(user.id);
  const done = await doneLessons(user.id);
  const progress = (await userCourses(user.id)).map((c) => ({
    id: c.id,
    title: c.title,
    icon: c.icon,
    accent: c.accent,
    progress: progressOf2(c.lessons, done),
    lessonCount: c.lessons.length
  }));
  const activity = await all("SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 6", user.id);
  const attempts = await all("SELECT id, kind, title, score, total, confidence, zone, created_at FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 10", user.id);
  const mastery = await all("SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 8", user.id);
  const outMastery = [];
  for (const m of mastery) {
    const [courseId, lessonId] = String(m.skill).split(":");
    const lesson = (await lessonsForUser(user.id, courseId)).find((l) => l.id === lessonId);
    outMastery.push({ skill: m.skill, title: lesson?.title || lessonId || m.skill, value: Math.round(m.value * 100) });
  }
  return json({ user: fresh, stats, progress, activity, attempts, mastery: outMastery });
});
add("GET", "/api/me/analysis", async ({ user }) => {
  const uid = user.id;
  const stats = await userStats(uid);
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 };
  const zoneRows = await all("SELECT zone, COUNT(*) n FROM answers WHERE user_id = ? GROUP BY zone", uid);
  zoneRows.forEach((r) => zones[r.zone] += r.n);
  const itemZones = await all(
    "SELECT zone, COUNT(*) n FROM attempt_items WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id = ?) GROUP BY zone",
    uid
  );
  itemZones.forEach((r) => zones[r.zone] += r.n);
  const pad = (n) => String(n).padStart(2, "0");
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = isoOf(/* @__PURE__ */ new Date());
  const pretty = (day) => {
    if (day === today) return "Today";
    const d = /* @__PURE__ */ new Date(`${day}T00:00:00`);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  const ansRows = await all("SELECT substr(created_at, 1, 10) day, correct, confidence, seconds, zone, question_id FROM answers WHERE user_id = ?", uid);
  const attRows = await all("SELECT substr(created_at, 1, 10) day, score, total, confidence, zone FROM attempts WHERE user_id = ? AND total > 0", uid);
  const dayMap = /* @__PURE__ */ new Map();
  const dayOf = (day) => {
    if (!dayMap.has(day)) dayMap.set(day, { day, total: 0, correct: 0, confWeight: 0, confSum: 0, seconds: 0, mastery: 0, blindness: 0 });
    return dayMap.get(day);
  };
  ansRows.forEach((r) => {
    const d = dayOf(r.day);
    d.total += 1;
    d.correct += r.correct ? 1 : 0;
    d.confWeight += 1;
    d.confSum += (r.confidence || 3) * 20;
    d.seconds += r.seconds || 0;
    if (r.zone === "mastery") d.mastery += 1;
    if (r.zone === "blindspot") d.blindness += 1;
  });
  attRows.forEach((r) => {
    const d = dayOf(r.day);
    d.total += r.total || 0;
    d.correct += r.score || 0;
    d.confWeight += r.total || 0;
    d.confSum += (r.confidence || 0) * (r.total || 0);
    d.mastery += r.zone === "mastery" ? 1 : 0;
    d.blindness += r.zone === "blindspot" ? 1 : 0;
  });
  const days = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({
    day: d.day,
    label: pretty(d.day),
    score: d.total ? Math.round(d.correct / d.total * 100) : 0,
    confidence: d.confWeight ? Math.round(d.confSum / d.confWeight) : 0,
    answers: d.total,
    correct: d.correct,
    mastery: d.mastery,
    blindness: d.blindness,
    seconds: d.seconds
  }));
  const counts = /* @__PURE__ */ new Map();
  days.forEach((d) => counts.set(d.day, d.answers));
  const heat = [];
  for (let i = 27; i >= 0; i -= 1) {
    const dt = /* @__PURE__ */ new Date();
    dt.setDate(dt.getDate() - i);
    const iso = isoOf(dt);
    const n = counts.get(iso) || 0;
    heat.push({ day: iso, label: pretty(iso), n, level: n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4, today: iso === today });
  }
  const activeSet = new Set(days.filter((d) => d.answers > 0).map((d) => d.day));
  let longest = 0;
  let runLen = 0;
  for (let i = 27; i >= 0; i -= 1) {
    if (activeSet.has(heat[i].day)) {
      runLen += 1;
      if (runLen > longest) longest = runLen;
    } else runLen = 0;
  }
  const totalSeconds = days.reduce((s, d) => s + d.seconds, 0);
  const totalAnswers = days.reduce((s, d) => s + d.answers, 0);
  const avgSeconds = totalAnswers ? Math.round(totalSeconds / totalAnswers) : 0;
  const calibration = days.map((d) => ({ day: d.label, conf: d.confidence, acc: d.score }));
  const quizRows = (await all(
    `SELECT a.id, a.kind, a.title, a.created_at,
              SUM(CASE WHEN i.zone = 'mastery' THEN 1 ELSE 0 END) mastery,
              SUM(CASE WHEN i.zone = 'impostor' THEN 1 ELSE 0 END) impostor,
              SUM(CASE WHEN i.zone = 'blindspot' THEN 1 ELSE 0 END) blindspot,
              SUM(CASE WHEN i.zone = 'discovery' THEN 1 ELSE 0 END) discovery
       FROM attempts a JOIN attempt_items i ON i.attempt_id = a.id
       WHERE a.user_id = ? GROUP BY a.id ORDER BY a.id DESC LIMIT 8`,
    uid
  )).reverse();
  const quizMix = quizRows.map((r) => ({
    quiz: new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    mastery: r.mastery || 0,
    impostor: r.impostor || 0,
    blindspot: r.blindspot || 0,
    discovery: r.discovery || 0
  }));
  if (!quizMix.length && totalAnswers > 0) {
    quizMix.push({ quiz: "Lesson answers", mastery: zones.mastery, impostor: zones.impostor, blindspot: zones.blindspot, discovery: zones.discovery });
  }
  const buckets = { easy: { s: 0, n: 0 }, medium: { s: 0, n: 0 }, hard: { s: 0, n: 0 } };
  ansRows.forEach((r) => {
    const diff = findQuestionById(r.question_id)?.difficulty || "medium";
    if (!buckets[diff]) buckets[diff] = { s: 0, n: 0 };
    buckets[diff].s += r.seconds || 0;
    buckets[diff].n += 1;
  });
  const responseTime = ["easy", "medium", "hard"].filter((d) => buckets[d].n > 0).map((d) => ({
    type: d[0].toUpperCase() + d.slice(1),
    actual: Math.round(buckets[d].s / buckets[d].n),
    expected: expectedSeconds(d)
  }));
  const misconceptions = days.map((d) => ({ week: d.label, open: d.blindness, resolved: d.mastery }));
  const rawByLesson = await all(
    `SELECT course_id, lesson_id, ROUND(AVG(correct) * 100) accuracy, ROUND(AVG(confidence) * 20) confidence, ROUND(AVG(seconds)) seconds, COUNT(*) n
     FROM answers WHERE user_id = ? GROUP BY lesson_id ORDER BY accuracy ASC`,
    uid
  );
  const byLesson = [];
  for (const r of rawByLesson) {
    const lesson = (await lessonsForUser(uid, r.course_id)).find((l) => l.id === r.lesson_id);
    byLesson.push({ ...r, title: lesson?.title || r.lesson_id, accuracy: r.accuracy || 0 });
  }
  const historyRows = await all("SELECT created_at, title, meta FROM events WHERE user_id = ? AND kind = 'quiz' ORDER BY id DESC LIMIT 8", uid);
  const history = historyRows.map((e) => ({ date: e.created_at, title: e.title, body: e.meta || "" }));
  return json({
    stats,
    zones,
    today,
    days,
    heat,
    activeDays: days.filter((d) => d.answers > 0).length,
    longestStreak: longest,
    avgSeconds,
    calibration,
    quizMix,
    responseTime,
    misconceptions,
    byLesson,
    history,
    attempts: await all("SELECT * FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 8", uid)
  });
});
add("PUT", "/api/notes", async ({ user, body }) => {
  const { courseId = "", lessonId = "", body: noteBody = "" } = body || {};
  if (!lessonId) return fail(400, "Lesson is required.");
  await run(
    `INSERT INTO notes (user_id, lesson_id, course_id, body, updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
    user.id,
    lessonId,
    courseId,
    String(noteBody).slice(0, 4e3),
    now()
  );
  return json({ saved: true, savedAt: now() });
});
add("POST", "/api/bookmarks/:courseId", async ({ user, params }) => {
  const exists = await one("SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?", user.id, params.courseId);
  if (exists) await run("DELETE FROM bookmarks WHERE user_id = ? AND course_id = ?", user.id, params.courseId);
  else await run("INSERT INTO bookmarks (user_id, course_id, created_at) VALUES (?,?,?)", user.id, params.courseId, now());
  return json({ bookmarked: !exists });
});
add("PATCH", "/api/me", async ({ user, body }) => {
  const { name, email, goal, timezone } = body || {};
  if (name !== void 0 && String(name).trim().length < 2) return fail(400, "Enter your name.");
  if (email !== void 0) {
    const clean2 = String(email).trim().toLowerCase();
    if (!emailOk(clean2)) return fail(400, "Enter a valid email address.");
    const other = await one("SELECT id FROM users WHERE email = ? AND id <> ?", clean2, user.id);
    if (other) return fail(409, "Another account uses this email.");
    await run("UPDATE users SET email = ? WHERE id = ?", clean2, user.id);
  }
  if (name !== void 0) await run("UPDATE users SET name = ? WHERE id = ?", String(name).trim().slice(0, 60), user.id);
  if (goal !== void 0) await run("UPDATE users SET goal = ? WHERE id = ?", Number(goal) || 20, user.id);
  if (timezone !== void 0) await run("UPDATE users SET timezone = ? WHERE id = ?", String(timezone).slice(0, 20), user.id);
  return json({ user: publicUser(await refreshUser(user.id)) });
});
add("POST", "/api/me/password", async ({ user, body }) => {
  const { current, next } = body || {};
  const row = await one("SELECT * FROM users WHERE id = ?", user.id);
  if (!await verifyPassword(String(current || ""), row.salt, row.pass_hash)) return fail(400, "Current password is not correct.");
  if (String(next || "").length < 6) return fail(400, "Use 6 or more characters.");
  const { hash, salt } = await hashPassword(String(next));
  await run("UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?", hash, salt, user.id);
  return json({ ok: true });
});
add("GET", "/api/uploads", async ({ user }) => {
  return json({ uploads: await all("SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC", user.id) });
});
add("POST", "/api/uploads", async ({ user, body }) => {
  const filename = String(body?.filename || "upload.pdf").slice(0, 120);
  const kind = String(body?.kind || "pdf");
  const text = String(body?.text || "").slice(0, 6e4);
  const pages = Math.max(1, Number(body?.pages) || 12);
  const info = await run(
    "INSERT INTO uploads (user_id, filename, kind, status, pages, course_id, created_at) VALUES (?,?,?,?,?,?,?)",
    user.id,
    filename,
    kind,
    "processing",
    pages,
    null,
    now()
  );
  const uploadId = Number(info.lastInsertRowid);
  const row = await one("SELECT class_key FROM users WHERE id = ?", user.id);
  const classKey = row?.class_key || "discovery";
  const lessons = buildCourseLessons(text, uploadId, { classKey });
  let courseId = null;
  let warning = "";
  let title = "";
  if (lessons.length) {
    courseId = `up-${uploadId}`;
    title = String(body?.title || filename.replace(/\.[^.]+$/, "")).trim().slice(0, 70) || `Uploaded course ${uploadId}`;
    await run("INSERT INTO custom_courses (id, user_id, title, payload, created_at) VALUES (?,?,?,?,?)", courseId, user.id, title, JSON.stringify(lessons), now());
    await run("UPDATE uploads SET status = 'ready', course_id = ? WHERE id = ?", courseId, uploadId);
    await addEvent(
      user.id,
      "upload",
      `Built course from ${filename}`,
      `${lessons.length} lessons \xB7 ${lessons.reduce((s, l) => s + l.questions.length, 0)} questions`,
      "#4f46e5"
    );
  } else {
    await run("UPDATE uploads SET status = 'needs text' WHERE id = ?", uploadId);
    warning = "This file has no readable text. Paste the text of your material and build again.";
  }
  return json({
    uploads: await all("SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC", user.id),
    courseId,
    title,
    lessonCount: lessons.length,
    questionCount: lessons.reduce((s, l) => s + l.questions.length, 0),
    plan: classPlan(classKey),
    warning
  });
});
add("GET", "/api/me/algorithm", async ({ user, url }) => {
  const fresh = publicUser(await refreshUser(user.id));
  const algorithm = algorithmFor(fresh.classKey);
  const done = await doneLessons(user.id);
  const list = await userCourses(user.id);
  const course = list.find((c) => c.id === (url.searchParams.get("course") || "")) || list[0];
  if (!course) return json({ user: fresh, plan: classPlan(fresh.classKey), path: [] });
  const masteryMap = {};
  for (const l of course.lessons) {
    masteryMap[l.id] = await masteryOf(user.id, `${course.id}:${l.id}`);
  }
  return json({
    user: fresh,
    course: { id: course.id, title: course.title },
    plan: classPlan(fresh.classKey),
    path: buildPath({ algorithm, lessons: course.lessons, mastery: masteryMap, done })
  });
});
add("POST", "/api/me/onboarding", async ({ user }) => {
  await run("UPDATE users SET onboarding_done = 1 WHERE id = ?", user.id);
  return json({ user: publicUser(await refreshUser(user.id)) });
});
var dayText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
add("GET", "/api/me/gamification", async ({ user }) => {
  const userId = user.id;
  const before = publicUser(await refreshUser(userId));
  await syncBadges(userId, before, before.streak || 0);
  const fresh = publicUser(await refreshUser(userId));
  const streak = fresh.streak || 0;
  const m = await metrics(userId);
  const map = await earnedMap(userId);
  const overall = withEarned(overallBadges(m, fresh, streak), map);
  const done = await doneLessons(userId);
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done));
  const scores = {};
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score;
  });
  const sets = (await userCourses(userId)).map((c) => courseBadges(c, doneSet, scores));
  const best = {};
  sets.flat().forEach((b) => {
    const seen = best[b.id];
    if (!seen) best[b.id] = b;
    else best[b.id] = { ...seen, earned: seen.earned || b.earned, progress: Math.max(seen.progress, b.progress) };
  });
  const course = Object.values(best);
  const icons = {
    lesson: { icon: "CheckCircle2", color: "#7c5cfc" },
    quiz: { icon: "Target", color: "#8b5cf6" },
    upload: { icon: "FileUp", color: "#4f46e5" },
    badge: { icon: "Medal", color: "#f59e0b" },
    user: { icon: "Sparkles", color: "#4f46e5" }
  };
  const timeline = (await all("SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 12", userId)).map((e) => ({
    id: e.id,
    date: dayText(e.created_at),
    title: e.title,
    body: e.meta || "",
    icon: (icons[e.kind] || icons.lesson).icon,
    color: e.tone || (icons[e.kind] || icons.lesson).color
  }));
  const every = [...overall, ...course];
  const tiers = ["bronze", "silver", "gold", "legend"].map((key) => {
    const inTier = every.filter((b) => b.tier === key);
    return { key, earned: inTier.filter((b) => b.earned).length, total: inTier.length };
  });
  const recent = (await recentUnlocks(userId, 8)).map((r) => {
    const found = every.find((b) => b.id === r.id);
    return found ? { ...found, earnedAt: r.earnedAt } : null;
  }).filter(Boolean);
  return json({
    user: fresh,
    stats: await userStats(userId),
    streak,
    overall,
    course,
    tiers,
    recent,
    timeline,
    earned: every.filter((b) => b.earned).length,
    total: every.length
  });
});
add("POST", "/api/library/search", async ({ user, body }) => {
  const q10 = String(body?.q || "").trim().slice(0, 200);
  if (q10.length < 2) return json({ results: [] });
  const rows = await all("SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5", user.id);
  const chunks = [...allCourseChunks(), ...uploadedChunks(ownCoursesFromRows(rows))];
  return json({ results: searchLibrary(q10, chunks) });
});
var chatLimiter = createRateLimiter({ limit: 30, windowMs: 6e4 });
add("POST", "/api/mt/chat", async ({ user, body }) => {
  const { message, courseId, history } = parseChatBody(body);
  if (!message) return fail(400, "Type a question for MT.");
  if (!chatLimiter(user.id)) return fail(429, "Too many messages. Wait a moment and try again.");
  const rows = await all("SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5", user.id);
  const masteryRows = await all("SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 3", user.id);
  const result = answerChat({
    message,
    courseId,
    history,
    classKey: user.class_key,
    ownCourses: ownCoursesFromRows(rows),
    masteryRows
  });
  if (result.error) return fail(result.status || 404, result.error);
  return json(result);
});
add("GET", "/api/health", async () => {
  const row = await one("SELECT COUNT(*) n FROM users");
  return json({ ok: true, users: row.n });
}, { auth: false });
add("POST", "/api/search", async ({ body }) => {
  const q10 = String(body?.q || "").trim().slice(0, 200);
  const context = String(body?.context || "").trim().slice(0, 80);
  if (!q10) return json({ results: [] });
  const query = context && !q10.toLowerCase().includes(context.toLowerCase()) ? `${q10} ${context}` : q10;
  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.t < 10 * 60 * 1e3) return json({ results: cached.r, query });
  try {
    const os = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=6&format=json&origin=*`,
      { headers: { "User-Agent": "MetacognitiveAITutor/1.0 (learning app)" } }
    );
    if (!os.ok) throw new Error(`wikipedia ${os.status}`);
    const data = await os.json();
    const hits = data?.query?.search || [];
    const strip = (s) => String(s || "").replace(/<[^>]+>/g, "");
    const results = hits.map((h) => ({
      title: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, "_"))}`,
      snippet: strip(h.snippet)
    }));
    await Promise.all(
      results.slice(0, 2).map(async (r) => {
        try {
          const sum = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
            { headers: { "User-Agent": "MetacognitiveAITutor/1.0 (learning app)" } }
          );
          if (!sum.ok) return;
          const sj = await sum.json();
          if (sj.extract) r.extract = sj.extract;
        } catch {
        }
      })
    );
    if (searchCache.size >= 200) searchCache.clear();
    searchCache.set(cacheKey, { t: Date.now(), r: results });
    return json({ results, query });
  } catch (err) {
    console.error("[search]", err?.message || err);
    return json({ error: "Web search is not reachable right now. Try again in a moment.", results: [] }, 502);
  }
});
async function handleApi(request, url) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": request.headers.get("origin") || "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS"
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  let body = {};
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      body = await request.json();
    } catch {
      body = {};
    }
  }
  try {
    for (const r of routes) {
      if (r.method !== request.method) continue;
      const m = url.pathname.match(r.re);
      if (!m) continue;
      const params = {};
      r.keys.forEach((k, i) => {
        params[k] = decodeURIComponent(m[i + 1] || "");
      });
      let user = null;
      if (r.auth) {
        user = await userFromRequest(request);
        if (!user) return withCors(json({ error: "Please sign in again." }, 401), corsHeaders);
      }
      const res = await r.handler({ request, url, body, params, user });
      return withCors(res, corsHeaders);
    }
    return withCors(json({ error: "Not found." }, 404), corsHeaders);
  } catch (err) {
    console.error("[api]", err?.stack || err);
    return withCors(json({ error: "Server error. Try again." }, 500), corsHeaders);
  }
}
var withCors = (res, headers) => {
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
};

// worker/index.js
var booted = null;
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      initDb(env.DB);
      if (!booted) {
        booted = (async () => {
          await ensureSchema();
          await seedDemo();
        })().catch((err) => {
          booted = null;
          throw err;
        });
      }
      try {
        await booted;
      } catch (err) {
        console.error("[boot]", err?.stack || err);
        return new Response(JSON.stringify({ error: "Server is not ready. Try again." }), {
          status: 500,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        });
      }
      return handleApi(request, url);
    }
    const res = await env.ASSETS.fetch(request);
    if (res.status === 404 && (request.method === "GET" || request.method === "HEAD")) {
      const fallback = new URL("/index.html", url);
      return env.ASSETS.fetch(new Request(fallback.toString(), { method: request.method, headers: request.headers }));
    }
    return res;
  }
};
export {
  worker_default as default
};
