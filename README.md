# Opening a chat while something interrupts React

Measures how long a transition that opens a long chat takes while urgent updates interrupt it. For [react/react#38863](https://github.com/react/react/pull/38863).

```sh
npm install
node bench.mjs redact pr=/path/to/react/build/node_modules
```

`react` (React 19.3.1) is always measured. Each extra `name=path` is a React build to compare with it, and `redact` is [TanStack Redact](https://github.com/TanStack/redact) 0.3.1. Build React with both flags on in `packages/shared/ReactFeatureFlags.js`:

```sh
RELEASE_CHANNEL=stable node ./scripts/rollup/build.js react/index,react/jsx,react/compiler-runtime,react-dom/index,react-dom/client,scheduler --type=NODE_PROD
```

It needs Node 20.19.0 or 22.12.0 and newer, and uses the installed Chrome. Set `CHROME_PATH` for another one, and `ROUNDS` for the number of rounds (5 by default).

## Scenarios

- **open**: a transition opens a chat. In the second one, a click updates an unrelated component every 50 ms.
- **switch while streaming**: the chat on the screen gets a chunk every 50 ms through `useSyncExternalStore`, like `useChat` does, and a transition opens another one.
- **each chunk costs 40 ms**: the same with a heavier streaming chat, which leaves the transition about 10 ms between chunks.

The time is from `startTransition` until the new chat is in the DOM, including layout but not paint. "Updates handled" is how many clicks or chunks got through in that time.

## Results

Opening a chat with 40 turns, median of 5 rounds with the range in brackets. React is 19.3.1. The PR is at [`589adaf`](https://github.com/react/react/commit/589adaf19d) with both flags on. Apple M2 Pro, Chrome 159.

| Normal speed, ms | React | React + PR | Redact |
| --- | ---: | ---: | ---: |
| Open | 105 [102-132] | 125 [123-127] | 118 [103-128] |
| Open, click every 50 ms | 5026 [5023-5072] | 118 [111-129] | 112 [96-124] |
| Switch while streaming | 5067 [5051-5073] | 108 [103-112] | 100 [90-110] |
| Switch, each chunk costs 40 ms | 5078 [5077-5100] | 367 [326-417] | 83 [79-85] |

| 4x CPU throttling, ms | React | React + PR | Redact |
| --- | ---: | ---: | ---: |
| Open | 501 [401-627] | 428 [419-533] | 464 [400-538] |
| Open, click every 50 ms | 5269 [5238-5637] | 385 [379-436] | 402 [361-620] |
| Switch while streaming | 5296 [5274-5338] | 403 [371-428] | 388 [320-1011] |
| Switch, each chunk costs 40 ms | 5320 [5319-5343] | 3362 [3201-4084] | 396 [340-437] |

- The 5 seconds are when React's transition lane expires. Until then, each update makes the render start over. It only happens when the chat takes longer to render than the time between two updates.
- With the PR, every message renders once. Without it, the 80 messages render about 6300 times in total at normal speed.
- The same commit with both flags off is as slow as React 19.3.1 in all interrupted rows, so the flags make the difference.
- Redact renders synchronously, so it can't be interrupted. It handled no updates until the chat was open, which blocks the page for the whole time in its column. React with the PR kept handling them:

| Updates handled while opening, 4x | React | React + PR | Redact |
| --- | ---: | ---: | ---: |
| Open, click every 50 ms | 99 | 6 | 0 |
| Switch while streaming | 99 | 7 | 0 |
| Switch, each chunk costs 40 ms | 98 | 65 | 0 |

### Memory

JS heap after GC with a 40-turn chat open, without interruptions, median of 5 rounds:

| MB | React | React + PR | Redact |
| --- | ---: | ---: | ---: |
| This benchmark, right after opening | 8.46 | 8.49 | 8.05 |
| This benchmark, after 100 chunks | 9.63 | 9.50 | 8.76 |
| Real app, right after opening | 44.8 | 43.5 | 45.5 |
| Real app, after 375 chunks | 49.6 | 47.1 | 50.2 |

The real app is private and its chat has many more components, so its rows can't be reproduced here.
