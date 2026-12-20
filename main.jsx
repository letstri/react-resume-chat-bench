import { memo, startTransition, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Streamdown } from 'streamdown'

const answer = (i) => `## Result ${i}

Here is what query ${i} shows. The **orders** table has \`customer_id\` without an index, so the planner falls back to a sequential scan over every partition.

1. Filter by \`created_at\` first, it cuts the rows by a factor of ${i + 3}.
2. Join \`customers\` only after the aggregate.
3. Keep the \`LIMIT\` outside of the subquery.

| customer | total | revenue |
| --- | --- | --- |
| Acme ${i} | 120 | 48200 |
| Globex | 98 | 33110 |
| Initech | 64 | 21875 |
| Umbrella | 51 | 18020 |

- The first customer alone brings a third of the revenue.
- Nothing was paid on the last two days, *check the import*.

> The index pays for itself after ${i + 1} runs.

Want me to add the index and run the query again?
`
const history = (turns, id) =>
  Array.from({ length: turns }, (_, i) => [
    { id: `${id}-q${i}`, text: `Show me the top customers for period ${i}` },
    { id: `${id}-a${i}`, text: answer(i) },
  ]).flat()
const long = Array.from({ length: 12 }, (_, i) => answer(500 + i)).join('\n')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// How many times chat B's messages rendered
let renders = null

const Actions = () =>
  ['Copy', 'Retry', 'Good', 'Bad'].map((label) => (
    <button key={label} type="button" aria-label={label}>
      <svg width="16" height="16" viewBox="0 0 24 24"><path d="M4 12h16M12 4v16" stroke="currentColor" /></svg>
    </button>
  ))

const Message = memo(function Message({ id, text }) {
  if (renders !== null && id.startsWith('b')) renders++
  return (
    <article>
      <Streamdown controls={false}>{text}</Streamdown>
      <Actions />
    </article>
  )
})

const Chat = ({ messages }) => {
  const scroller = useRef(null)
  // Stick to the bottom, like chats do
  useLayoutEffect(() => {
    scroller.current.scrollTop = scroller.current.scrollHeight
  })
  return (
    <div ref={scroller} style={{ height: 700, overflow: 'auto' }}>
      {messages.map((message) => (
        <Message key={message.id} id={message.id} text={message.text} />
      ))}
    </div>
  )
}

// The answer that streams lives outside of React, like with useChat
let streamed = []
const listeners = new Set()
const push = (messages) => {
  streamed = messages
  for (const listener of listeners) listener()
}
const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
// Milliseconds of extra work for each chunk, to stand in for a heavier chat
let chunkCost = 0
const StreamingChat = () => {
  const messages = useSyncExternalStore(subscribe, () => streamed)
  const end = performance.now() + chunkCost
  while (performance.now() < end);
  return (
    <div id="streaming">
      <Chat messages={messages} />
    </div>
  )
}

let press
const Draft = () => {
  const [count, setCount] = useState(0)
  return (
    <button type="button" ref={(node) => { press = () => node?.click() }} onClick={() => setCount(count + 1)}>
      {count}
    </button>
  )
}

let show
const Page = () => {
  const [page, setPage] = useState(null)
  show = setPage
  if (page === 'streaming') return <StreamingChat />
  return page ? <div id="opened"><Chat messages={page} /></div> : <p>Empty</p>
}

createRoot(document.getElementById('root')).render(<><Draft /><Page /></>)

const opened = async (turns) => {
  const messages = history(turns, 'b')
  renders = 0
  const start = performance.now()
  await new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (document.getElementById('opened')) {
        observer.disconnect()
        resolve()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    startTransition(() => show(messages))
  })
  const total = performance.now() - start
  const result = { total, renders, messages: messages.length }
  renders = null
  return result
}

window.bench = {
  // Open a chat. With `every`, a click updates something else every so many ms.
  async open({ turns, every }) {
    let updates = 0
    const click = () => {
      press()
      updates++
    }
    const timer = every ? setInterval(click, every) : 0
    const result = await opened(turns)
    clearInterval(timer)
    return { ...result, updates }
  },
  // Open a chat while the one on the screen streams an answer, a chunk every 50 ms.
  async switch({ cost = 0, turns }) {
    chunkCost = cost
    const before = history(3, 'a')
    let chunks = 1
    const chunk = () => push([...before, { id: 'a-q', text: 'And now?' }, { id: 'a-live', text: long.slice(0, chunks++ * 55) }])
    chunk()
    show('streaming')
    await wait(800)
    const timer = setInterval(chunk, 50)
    await wait(500)
    const first = chunks
    const result = await opened(turns)
    clearInterval(timer)
    return { ...result, updates: chunks - first }
  },
  // Keep a chat open while it streams, for memory.
  async stream({ turns, updates }) {
    const before = history(turns, 'a')
    push(before)
    show('streaming')
    await wait(1000)
    for (let i = 1; i <= updates; i++) {
      push([...before, { id: 'a-live', text: long.slice(0, i * 55) }])
      await wait(50)
    }
  },
  async close() {
    show(null)
    await wait(300)
  },
}
