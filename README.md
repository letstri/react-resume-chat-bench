# Opening a chat while something interrupts React

Measures how long a transition that opens a long chat takes while urgent updates interrupt it. For [react/react#38863](https://github.com/react/react/pull/38863).

```sh
npm install
node bench.mjs pr=/path/to/react/build/node_modules
```

`npm` (React 19.3.1) is always measured. Each extra `name=path` is a React build to compare with it. Build React with both flags on in `packages/shared/ReactFeatureFlags.js`:

```sh
RELEASE_CHANNEL=stable node ./scripts/rollup/build.js react/index,react/jsx,react/compiler-runtime,react-dom/index,react-dom/client,scheduler --type=NODE_PROD
```

It uses the installed Chrome. Set `CHROME_PATH` for another one, and `ROUNDS` for the number of rounds (5 by default).

## Scenarios

- **open**: a transition opens a chat. In the second one, a click updates an unrelated component every 50 ms.
- **switch while streaming**: the chat on the screen gets a chunk every 50 ms through `useSyncExternalStore`, like `useChat` does, and a transition opens another one.
- **each chunk costs 40 ms**: the same with a heavier streaming chat, which leaves the transition about 10 ms between chunks.

Each row shows when the last message of the new chat rendered, and how many renders its messages took in total.
