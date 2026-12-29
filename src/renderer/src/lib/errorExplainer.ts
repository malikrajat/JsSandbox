import type { Runtime } from '../../../shared/types'

export interface ErrorSuggestion {
  label: string
  code: string
  note?: string
}

export interface ErrorExplanation {
  id: string
  title: string
  summary: string
  cause: string
  fixes: string[]
  docsUrl: string
  docsLabel: string
  suggestion?: ErrorSuggestion
  confidence: 'high' | 'medium' | 'low'
}

export interface ExplainErrorOptions {
  runtime?: Runtime
  code?: string
}

const MDN = 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Errors'

function q(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 160)
}

/**
 * Offline, rule-based error explainer. The first matching rule wins so the
 * output stays focused; unknown errors still get a useful triage checklist.
 */
export function explainError(rawText: string, options: ExplainErrorOptions = {}): ErrorExplanation {
  const text = rawText || 'Unknown error'
  const firstLine = q(text.split('\n').find((line) => line.trim()) || text)

  const propertyMatch = text.match(
    /Cannot read propert(?:y|ies) of (undefined|null)(?: \(reading ['"]([^'"]+)['"]\))?/
  )
  if (propertyMatch) {
    const target = propertyMatch[1]
    const property = propertyMatch[2]
    const label = property ? `'${property}'` : 'a property'
    return {
      id: 'read-property-of-nullish',
      title: `Cannot read ${label} of ${target}`,
      summary: `The value you tried to read ${label} from is ${target}.`,
      cause: `A variable, parameter, or API result is ${target} at the moment it is accessed. Common sources are an object property that was never set, Array.find/findIndex returning undefined, a missing DOM element, or an async value that has not loaded yet.`,
      fixes: [
        `Guard the value before reading ${label} (optional chaining or an explicit check).`,
        'Check the spelling of the property and inspect the object with console.log right before this line.',
        'If the value comes from an array search, remember Array.find returns undefined when nothing matches.'
      ],
      docsUrl: `${MDN}/Cannot_read_property`,
      docsLabel: 'MDN: Cannot read property',
      suggestion: {
        label: 'Safe property access',
        note: 'Use optional chaining until you know the value always exists.',
        code: `const user = { profile: { name: 'Ada' } }\nconsole.log(user?.profile?.name ?? 'Anonymous')\n\n// Guard a possibly missing array result\nconst found = [1, 2, 3].find((value) => value > 10)\nif (found === undefined) {\n  console.log('No match found')\n}`
      },
      confidence: 'high'
    }
  }

  const referenceMatch = text.match(/([A-Za-z_$][\w$]*) is not defined/)
  const runtimeGlobals = new Set([
    'document',
    'window',
    'localStorage',
    'sessionStorage',
    'navigator',
    'process',
    'require',
    '__dirname',
    '__filename',
    'Buffer'
  ])
  if (referenceMatch && !runtimeGlobals.has(referenceMatch[1])) {
    const name = referenceMatch[1]
    return {
      id: 'not-defined',
      title: `${name} is not defined`,
      summary: `JavaScript looked for an identifier named ${name} but no variable, import, or global with that name exists.`,
      cause: `'${name}' is either misspelled, declared in a different scope/block, read before it is initialized (temporal dead zone), or expected to come from an import that was not added.`,
      fixes: [
        `Declare it with const/let/var or add the missing import.`,
        'Check spelling and capitalization; JavaScript is case-sensitive.',
        'If it is a browser or Node global, confirm the current runtime provides it.'
      ],
      docsUrl: `${MDN}/Undeclared_variable`,
      docsLabel: 'MDN: Undeclared variable',
      suggestion: {
        label: 'Declare before use',
        note: `Replace the placeholder value with the intended ${name} value or import.`,
        code: `const ${name.replace(/[^\w$]/g, '_')} = 'replace with the real value'\nconsole.log(${name.replace(/[^\w$]/g, '_')})`
      },
      confidence: 'high'
    }
  }

  if (/Assignment to constant variable/i.test(text)) {
    return {
      id: 'assignment-to-constant',
      title: 'Assignment to constant variable',
      summary: 'Code tried to give a new value to a variable declared with const.',
      cause:
        'const bindings cannot be reassigned, and const objects/arrays are still mutable internally. This often comes from a loop counter, accumulator, or swapped variable declared as const.',
      fixes: [
        'Use let for variables that change after initialization.',
        'For objects or arrays, mutate a property/item or copy into a new value instead of reassigning.',
        'For API results, use a new variable name for the transformed value.'
      ],
      docsUrl: `${MDN}/Invalid_const_assignment`,
      docsLabel: 'MDN: Invalid const assignment',
      suggestion: {
        label: 'Use let for reassignment',
        code: `let total = 0\nfor (const value of [1, 2, 3]) {\n  total += value\n}\nconsole.log(total)`
      },
      confidence: 'high'
    }
  }

  if (/Maximum call stack size exceeded/i.test(text)) {
    return {
      id: 'stack-overflow',
      title: 'Maximum call stack size exceeded',
      summary:
        'A function kept calling itself (directly or indirectly) until the call stack ran out of room.',
      cause:
        'A recursive function is missing a base case, the base case never becomes true, or a function calls itself by accident.',
      fixes: [
        'Add or fix the base case so recursion always moves toward it.',
        'Make sure each recursive call changes the argument.',
        'Consider an iterative loop or a Map cache for large inputs.'
      ],
      docsUrl: `${MDN}/Too_much_recursion`,
      docsLabel: 'MDN: Too much recursion',
      suggestion: {
        label: 'Recursion with a base case',
        code: `function factorial(n) {\n  if (n <= 1) return 1\n  return n * factorial(n - 1)\n}\nconsole.log(factorial(5))`
      },
      confidence: 'high'
    }
  }

  if (
    /JSON\.parse|Unexpected end of JSON input|Unexpected token .* in JSON/i.test(text) ||
    /Unexpected token .*JSON/i.test(text)
  ) {
    return {
      id: 'json-parse',
      title: 'Invalid JSON',
      summary: 'JSON.parse or a JSON response could not be parsed.',
      cause:
        'The input is empty, truncated, uses single quotes/trailing commas, or the server returned HTML or plain text instead of JSON.',
      fixes: [
        'Log the raw response text and check response.ok before calling response.json().',
        'Validate the text with JSON.parse inside try/catch and handle malformed data.',
        'Remove trailing commas and use double-quoted keys/strings.'
      ],
      docsUrl: `${MDN}/JSON_bad_parse`,
      docsLabel: 'MDN: JSON parse error',
      suggestion: {
        label: 'Safe JSON parsing',
        code: `const raw = '{"name":"Ada"}'\ntry {\n  const data = JSON.parse(raw)\n  console.log(data.name)\n} catch (error) {\n  console.error('Invalid JSON:', error.message)\n}`
      },
      confidence: /JSON/i.test(text) ? 'high' : 'medium'
    }
  }

  if (
    /Unexpected token|SyntaxError|Invalid or unexpected token|Unexpected identifier|Unexpected end of input/i.test(
      text
    )
  ) {
    return {
      id: 'syntax-error',
      title: 'Syntax error',
      summary: 'JavaScript could not parse a line before running it.',
      cause:
        'A bracket, quote, parenthesis, or keyword is missing or misplaced. Import statements and top-level await only work in supported module contexts.',
      fixes: [
        'Check the reported line and the line just before it for mismatched (), {}, or quotes.',
        'Look for a missing comma or arrow-function body around the caret.',
        'Run Format code to let Prettier expose the structural mistake.'
      ],
      docsUrl: `${MDN}/SyntaxError`,
      docsLabel: 'MDN: SyntaxError',
      confidence: 'medium'
    }
  }

  if (
    /Failed to resolve module specifier|Cannot find module|ERR_MODULE_NOT_FOUND|Could not resolve/i.test(
      text
    )
  ) {
    return {
      id: 'module-not-found',
      title: 'Module could not be resolved',
      summary:
        'An import or require() points at a package or file that is not available in this workspace.',
      cause:
        'The package is not installed, the relative path is wrong, or the module is a Node.js built-in being used in the Browser runtime.',
      fixes: [
        'Install the package in the current working directory (NPM panel or terminal).',
        'Check the import path, extension, and package name spelling.',
        'For node:fs, node:path and other built-ins, switch to the Node.js runtime.'
      ],
      docsUrl: 'https://nodejs.org/api/modules.html',
      docsLabel: 'Node.js: Modules',
      confidence: 'high'
    }
  }

  if (
    /document is not defined|window is not defined|localStorage is not defined|navigator is not defined/i.test(
      text
    )
  ) {
    const api = text.match(/(document|window|localStorage|navigator) is not defined/)?.[1] ?? 'DOM'
    return {
      id: 'dom-missing',
      title: `${api} is not available in this runtime`,
      summary: `The snippet uses the browser API '${api}', but it is running in ${options.runtime === 'node' || !options.runtime ? 'Node.js' : options.runtime} where that global does not exist.`,
      cause:
        'Node.js has no DOM. Browser APIs only exist in the Browser runtime, or in Hybrid where a DOM is emulated.',
      fixes: [
        'Switch the runtime to Browser or Browser & Node.js.',
        'If the code must run in both places, guard browser access with typeof document !== "undefined".'
      ],
      docsUrl: `${MDN}/ReferenceError`,
      docsLabel: 'MDN: ReferenceError',
      suggestion: {
        label: 'Guard browser APIs',
        code: `if (typeof document !== 'undefined') {\n  document.body.textContent = 'Hello from the browser'\n} else {\n  console.log('No DOM in this runtime')\n}`
      },
      confidence: 'high'
    }
  }

  if (
    /process is not defined|require is not defined|__dirname is not defined|Buffer is not defined/i.test(
      text
    )
  ) {
    const api = text.match(/(process|require|__dirname|Buffer) is not defined/)?.[1] ?? 'Node API'
    return {
      id: 'node-missing',
      title: `${api} is not available in the Browser runtime`,
      summary: `The snippet uses the Node.js API '${api}', which the Browser sandbox does not provide.`,
      cause:
        'Browser snippets run inside a sandboxed iframe without Node.js built-ins. process.env is only a small shim for environment variables.',
      fixes: [
        'Switch the runtime to Node.js or Browser & Node.js.',
        'Replace require() with an ES import, or guard Node-only code.'
      ],
      docsUrl: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules',
      docsLabel: 'MDN: JavaScript modules',
      confidence: 'high'
    }
  }

  const notFunction = text.match(/([A-Za-z_$][\w$.]*) is not a function/)
  if (notFunction) {
    return {
      id: 'not-a-function',
      title: `${notFunction[1]} is not a function`,
      summary: `Code tried to call ${notFunction[1]}, but its value is not callable.`,
      cause:
        'The name may be misspelled, a default import may need to be a named import, the value may still be undefined, or a method may not exist on that type.',
      fixes: [
        'Log the value and typeof before calling it.',
        'Check that the imported package exports it as a named or default export.',
        'Confirm the method exists on this type (for example, arrays use map, not each).'
      ],
      docsUrl: `${MDN}/Not_a_function`,
      docsLabel: 'MDN: Not a function',
      confidence: 'high'
    }
  }

  if (/is not iterable/i.test(text)) {
    return {
      id: 'not-iterable',
      title: 'Value is not iterable',
      summary: 'A spread, for...of, or destructuring pattern expected an iterable value.',
      cause:
        'Plain objects, numbers, and null/undefined cannot be iterated directly. Object spread is allowed, but Array destructuring or for...of requires an array, string, Map, Set or similar.',
      fixes: [
        'Use Object.entries/Object.keys/Object.values to iterate an object.',
        'Use array destructuring for arrays and object destructuring for objects.',
        'Guard possibly undefined values with a fallback such as values ?? [].'
      ],
      docsUrl: `${MDN}/Not_iterable`,
      docsLabel: 'MDN: Not iterable',
      suggestion: {
        label: 'Iterate an object safely',
        code: `const scores = { Ada: 10, Grace: 12 }\nfor (const [name, score] of Object.entries(scores)) {\n  console.log(name, score)\n}`
      },
      confidence: 'high'
    }
  }

  if (/fetch failed|Failed to fetch|NetworkError|CORS|Load failed/i.test(text)) {
    return {
      id: 'network-error',
      title: 'Network request failed',
      summary: 'fetch() could not complete the request.',
      cause:
        'The URL may be unreachable, offline, blocked by CORS (in Browser), or the server may have refused the connection.',
      fixes: [
        'Check the URL and test it in a browser or with curl.',
        'For Browser calls, confirm the server allows CORS from an opaque/null origin or switch to Node.js.',
        'Check response.ok and wrap fetch in try/catch to show a useful message.'
      ],
      docsUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch',
      docsLabel: 'MDN: Using Fetch',
      confidence: 'medium'
    }
  }

  if (/not a constructor/i.test(text)) {
    return {
      id: 'not-a-constructor',
      title: 'Value is not a constructor',
      summary:
        'The new keyword was used with something that is not a class or constructor function.',
      cause:
        'The import may be a factory function or a namespace object, or the name may refer to undefined because of a wrong import shape.',
      fixes: [
        'Check the package documentation for default vs named exports.',
        'Call factory functions without new.',
        'Log the imported value to confirm its shape.'
      ],
      docsUrl: `${MDN}/Not_a_constructor`,
      docsLabel: 'MDN: Not a constructor',
      confidence: 'high'
    }
  }

  return {
    id: 'generic',
    title: firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine,
    summary: 'The run stopped with an error that does not match a built-in explainer rule yet.',
    cause: firstLine,
    fixes: [
      'Read the first stack frame pointing at your snippet; that is usually the failing line.',
      'Log the inputs on the line above and check for undefined/null values.',
      'Check the runtime: Node.js-only APIs do not exist in Browser unless you switch runtimes.'
    ],
    docsUrl: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Errors',
    docsLabel: 'MDN: JavaScript error reference',
    confidence: 'low'
  }
}
