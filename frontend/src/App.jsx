import { useState, useEffect, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

loader.config({ monaco });
import * as Y from 'yjs';
import { MonacoBinding } from 'y-monaco';

function App() {
  const [doc, setDoc] = useState(null);
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [wsStatus, setWsStatus] = useState('disconnected');
  const [lastMessage, setLastMessage] = useState('');
  const [roomCount, setRoomCount] = useState(null);
  const [people, setPeople] = useState([]);
  const [remoteCursors, setRemoteCursors] = useState({});
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef(null);
  const ydocRef = useRef(null);
  const bindingRef = useRef(null);
  const pendingUpdatesRef = useRef([]);
  const setupDocIdRef = useRef(null);
  const syncCountRef = useRef(null);
  const hasSyncedRef = useRef(false);
  const docRef = useRef(null);
  const [myName, setMyName] = useState('');
  const myColor = useRef(['#e91e63', '#2196f3', '#4caf50', '#ff9800', '#9c27b0', '#00bcd4'][Math.floor(Math.random() * 6)]);
  const wsRef = useRef(null);

  useEffect(() => {
    fetch('http://localhost:8080/api/docs/welcome')
      .then(res => res.json())
      .then(data => {
        setDoc(data);
        setContent(data.content);
      })
      .catch(err => console.error("Error fetching doc:", err));
  }, []);

  useEffect(() => {
    let stopped = false;
    let retryDelay = 1000;
    let retryTimer = null;
    let ws = null;

    const connect = () => {
      ws = new WebSocket('ws://localhost:8080/ws');
      wsRef.current = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        retryDelay = 1000;
        setWsStatus('connected');
      };
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        const update = new Uint8Array(e.data);
        if (ydocRef.current) {
          Y.applyUpdate(ydocRef.current, update, 'remote');
        } else {
          pendingUpdatesRef.current.push(update);
        }
        return;
      }
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'joined' || msg.type === 'presence') {
          setRoomCount(msg.count);
          if (msg.people) setPeople(msg.people);
        } else if (msg.type === 'cursor') {
          setRemoteCursors(prev => ({ ...prev, [msg.name]: msg }));
        } else if (msg.type === 'sync-complete') {
          seedIfNeeded(msg.updates);
        }
        else setLastMessage(e.data);
      } catch {
        setLastMessage(e.data);
      }
    };
      ws.onclose = () => {
        setWsStatus('disconnected');
        setRemoteCursors({});
        if (!stopped) {
          retryTimer = setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 5000);
        }
      };
      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (ws) ws.close();
    };
  }, []);

  useEffect(() => {
    if (wsStatus === 'connected' && doc?.id && myName && wsRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'join', room: doc.id, name: myName, color: myColor.current }));
    }
  }, [wsStatus, doc?.id, myName]);

  useEffect(() => {
    let name = localStorage.getItem('livedoc-name');
    if (!name) {
      name = window.prompt('Your name for LiveDoc:', '') || 'Guest';
      localStorage.setItem('livedoc-name', name);
    }
    setMyName(name);
  }, []);

  useEffect(() => {
    if (doc) setTitle(doc.title || 'Untitled');
  }, [doc?.id]);

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    let style = document.getElementById('remote-cursor-styles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'remote-cursor-styles';
      document.head.appendChild(style);
    }
    const cursors = Object.values(remoteCursors);
    style.textContent = cursors.map(c => {
      const key = c.color.replace('#', '');
      return `.rc-caret-${key} { border-left: 2px solid ${c.color}; margin-left: -1px; }
              .rc-flag-${key} { background: ${c.color}; color: white; font-size: 10px; padding: 0 4px; border-radius: 3px; }`;
    }).join('\n');
    const decorations = cursors.map(c => {
      const key = c.color.replace('#', '');
      return {
        range: new monaco.Range(c.line, c.column, c.line, c.column),
        options: {
          className: `rc-caret-${key}`,
          before: { content: ` ${c.name} `, inlineClassName: `rc-flag-${key}` }
        }
      };
    });
    if (!decorationsRef.current) {
      decorationsRef.current = editor.createDecorationsCollection(decorations);
    } else {
      decorationsRef.current.set(decorations);
    }
  }, [remoteCursors]);

  const seedIfNeeded = (updateCount) => {
    syncCountRef.current = updateCount;
    const ydoc = ydocRef.current;
    const currentDoc = docRef.current;
    if (!ydoc || !currentDoc) return;
    const ytext = ydoc.getText('content');
    if (updateCount === 0 && ytext.length === 0 && currentDoc.content) {
      ytext.insert(0, currentDoc.content);
    }
    if (hasSyncedRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      // reconnect: push my full state so offline typing reaches everyone
      wsRef.current.send(Y.encodeStateAsUpdate(ydoc));
    }
    hasSyncedRef.current = true;
  };

  const setupYjs = () => {
    const editor = editorRef.current;
    const currentDoc = docRef.current;
    if (!editor || !currentDoc) return;
    if (setupDocIdRef.current === currentDoc.id) return;
    setupDocIdRef.current = currentDoc.id;
    if (bindingRef.current) bindingRef.current.destroy();
    if (ydocRef.current) ydocRef.current.destroy();
    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;
    const ytext = ydoc.getText('content');
    pendingUpdatesRef.current.forEach(u => Y.applyUpdate(ydoc, u, 'remote'));
    pendingUpdatesRef.current = [];
    ydoc.on('update', (update, origin) => {
      if (origin !== 'remote' && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(update);
      }
    });
    ytext.observe(() => setContent(ytext.toString()));
    bindingRef.current = new MonacoBinding(ytext, editor.getModel(), new Set([editor]));
    if (syncCountRef.current !== null) seedIfNeeded(syncCountRef.current);
  };

  useEffect(() => {
    docRef.current = doc;
    setupYjs();
  }, [doc?.id]);

  const handleNew = async () => {
    const res = await fetch('http://localhost:8080/api/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Untitled', content: '' })
    });
    const data = await res.json();
    setDoc(data);
    setContent(data.content);
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await fetch(`http://localhost:8080/api/docs/${doc.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...doc, title, content })
    });
    const data = await res.json();
    setDoc(data);
    setSaving(false);
  };

  if (!doc) return <div style={{ padding: '20px', color: 'white', background: '#1e1e1e', height: '100vh' }}>Loading from database...</div>;

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif', background: '#1e1e1e', color: 'white', minHeight: '100vh' }}>
<div style={{ display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'center' }}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Document name"
          style={{ fontSize: '32px', textAlign: 'center', background: 'transparent', color: 'white', border: 'none', borderBottom: '1px solid #555', outline: 'none', width: '420px' }}
        />
        <span style={{ color: '#888' }}>(v{doc.version || 0})</span>
      </div>
      <p style={{ color: wsStatus === 'connected' ? '#4caf50' : '#f44336' }}>
        ● {wsStatus}{roomCount !== null ? ` — ${roomCount} in this room` : ''}
      </p>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '10px' }}>
        {people.map((person, i) => (
          <span key={i} style={{ color: person.color }}>● {person.name}</span>
        ))}
      </div>
      <div style={{ height: '60vh', border: '1px solid #444', marginBottom: '10px' }}>
        <Editor
          height="100%"
          defaultLanguage="java"
          onMount={(editor, monaco) => {
            editorRef.current = editor;
            monacoRef.current = monaco;
            setupYjs();
            editor.onDidChangeCursorPosition((e) => {
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({
                  type: 'cursor',
                  line: e.position.lineNumber,
                  column: e.position.column
                }));
              }
            });
          }}
          theme="vs-dark"
        />
      </div>
      <button
        onClick={handleNew}
        style={{ padding: '10px 20px', fontSize: '16px', cursor: 'pointer', marginRight: '10px', background: '#2d2d2d', color: 'white', border: '1px solid #555', borderRadius: '4px' }}
      >
        New Document
      </button>
      <button
        onClick={handleSave}
        disabled={saving}
        style={{ padding: '10px 20px', fontSize: '16px', cursor: 'pointer', background: '#007acc', color: 'white', border: 'none', borderRadius: '4px' }}
      >
        {saving ? 'Saving...' : 'Save Document'}
      </button>
    </div>
  );
}

export default App;