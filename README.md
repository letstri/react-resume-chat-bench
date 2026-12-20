# Opening a chat while something interrupts React

Measures how long a transition that opens a long chat takes while urgent updates interrupt it. For [react/react#38863](https://github.com/react/react/pull/38863).

```sh
npm install
node bench.mjs pr=/path/to/react/build/node_modules
```

`react` (React 19.3.1) is always measured. Each extra `name=path` is a React build to compare with it. Build React with both flags on in `packages/shared/ReactFeatureFlags.js`:

```sh
RELEASE_CHANNEL=stable node ./scripts/rollup/build.js react/index,react/jsx,react/compiler-runtime,react-dom/index,react-dom/client,scheduler --type=NODE_PROD
```

It uses the installed Chrome. Set `CHROME_PATH` for another one, and `ROUNDS` for the number of rounds (5 by default).

## Scenarios

- **open**: a transition opens a chat. In the second one, a click updates an unrelated component every 50 ms.
- **switch while streaming**: the chat on the screen gets a chunk every 50 ms through `useSyncExternalStore`, like `useChat` does, and a transition opens another one.
- **each chunk costs 40 ms**: the same with a heavier streaming chat, which leaves the transition about 10 ms between chunks.

Each row shows when the last message of the new chat rendered, and how many renders its messages took in total.

## Results

React 19.3.1 against React with the PR at [`589adaf`](https://github.com/react/react/commit/589adaf19d) with both flags on. Apple M2 Pro, Chrome 159, median of 5 rounds. 4x is Chrome's CPU throttling.

| Opening a chat with 40 turns | React, 1x | React + PR, 1x | React, 4x | React + PR, 4x |
| --- | ---: | ---: | ---: | ---: |
| Open | 124 ms | 128 ms | 458 ms | 502 ms |
| Open, click every 50 ms | 5024 ms | **120 ms** | 5261 ms | **437 ms** |
| Switch while streaming | 5068 ms | **111 ms** | 5329 ms | **391 ms** |
| Switch while streaming, each chunk costs 40 ms | 5073 ms | **368 ms** | 5347 ms | **3581 ms** |

With the PR every message renders once. Without it, they render up to 6610 times in total for 80 messages.

### Memory

JS heap after GC, with a 40-turn chat open:

| | React | React + PR |
| --- | ---: | ---: |
| This benchmark, right after opening | 8.45 MB | 8.49 MB |
| This benchmark, after 200 chunks | 9.22 MB | 9.28 MB |
| Real app, right after opening | 44.8 MB | **43.5 MB** |
| Real app, after 375 chunks | 49.6 MB | **47.1 MB** |

The real app is private and its chat has many more components, so its rows can't be reproduced here. This benchmark doesn't show the difference.
