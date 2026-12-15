import { useState, useEffect, useRef } from 'react';
import Editor, { loader, DiffEditor } from '@monaco-editor/react';
import './App.css';
import * as monaco from 'monaco-editor';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

loader.config({ monaco });
import * as Y from 'yjs';
import { MonacoBinding } from 'y-monaco';

function App() {
  const [doc, setDoc] = useState(null);
  const [docList, setDocList] = useState([]);
  const [authToken, setAuthToken] = useState(() => localStorage.getItem('livedoc-token') || '');
  const [permission, setPermission] = useState('edit');
  const [showShare, setShowShare] = useState(false);
  const [shareLink, setShareLink] = useState('');
  const [confirmModal, setConfirmModal] = useState(null);
  const [toast, setToast] = useState('');
  const [runOutput, setRunOutput] = useState(null);
  const [runBusy, setRunBusy] = useState(false);
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };
  const shareRef = useRef(null);
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authError, setAuthError] = useState('');
  const authHeaders = () => authToken ? { Authorization: 'Bearer ' + authToken } : {};
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [versions, setVersions] = useState([]);
  const [diffVersion, setDiffVersion] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [wsStatus, setWsStatus] = useState('disconnected');
  const [lastMessage, setLastMessage] = useState('');
  const [roomCount, setRoomCount] = useState(null);
  const [people, setPeople] = useState([]);
  const [remoteCursors, setRemoteCursors] = useState({});
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const autocompleteRef = useRef(true);
  const [autocompleteOn, setAutocompleteOn] = useState(true);
  const [sideTab, setSideTab] = useState('ai');
  const sideTabRef = useRef('ai');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatUnread, setChatUnread] = useState(0);
  const [comments, setComments] = useState([]);
  const [commentInput, setCommentInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  const [expandedProject, setExpandedProject] = useState(null);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState('');
  const [filePathInput, setFilePathInput] = useState('');
  const [openTabs, setOpenTabs] = useState([]);
  const [showTerminal, setShowTerminal] = useState(false);
  const terminalDivRef = useRef(null);
  const termInstanceRef = useRef(null);
  const termWsRef = useRef(null);
  const saveRef = useRef(null);
  const runRef = useRef(null);
  const maybeCompactRef = useRef(null);
  const decorationsRef = useRef(null);
  const ydocRef = useRef(null);
  const bindingRef = useRef(null);
  const pendingUpdatesRef = useRef([]);
  const setupDocIdRef = useRef(null);
  const syncInfoRef = useRef(null);
  const hasSyncedRef = useRef(false);
  const docRef = useRef(null);
  const [myName, setMyName] = useState('');
  const [language, setLanguage] = useState('java');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const myColor = useRef(['#e91e63', '#2196f3', '#4caf50', '#ff9800', '#9c27b0', '#00bcd4'][Math.floor(Math.random() * 6)]);
  const wsRef = useRef(null);

  const refreshList = () => {
    fetch('http://localhost:8080/api/docs', { headers: authHeaders() })
      .then(res => res.json())
      .then(setDocList)
      .catch(err => console.error("Error fetching list:", err));
  };

  const openDocument = (id) => {
    const known = docList.find(d => d.id === id);
    setOpenTabs(prev => prev.some(t => t.id === id)
      ? prev
      : [...prev, { id, title: known?.title || 'Document', filePath: known?.filePath || '' }]);
    const shareQuery = shareRef.current?.docId === id ? '?share=' + shareRef.current.token : '';
    fetch('http://localhost:8080/api/docs/' + id + shareQuery, { headers: authHeaders() })
      .then(res => res.json())
      .then(data => {
        setDoc(data);
        setContent(data.content);
      })
      .catch(err => {
        console.error("Error opening doc:", err);
        setLoadError('Could not load document. Is the backend running on port 8080?');
      });
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const docId = params.get('doc');
    const share = params.get('share');
    if (docId && share) shareRef.current = { docId, token: share };
    if (docId) {
      openDocument(docId);
    } else {
      fetch('http://localhost:8080/api/docs/welcome')
        .then(res => res.json())
        .then(data => {
          setDoc(data);
          setContent(data.content);
        })
        .catch(err => {
          console.error("Error fetching doc:", err);
          setLoadError('Could not reach the backend. Is it running on port 8080?');
        });
    }
    refreshList();
  }, []);

  // keep URL and list in sync with the open document
  useEffect(() => {
    if (doc?.id) {
      const url = new URL(window.location);
      url.searchParams.set('doc', doc.id);
      window.history.replaceState({}, '', url);
      refreshList();
    }
  }, [doc?.id, doc?.version]);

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
        } else if (msg.type === 'chat') {
          setChatMessages(prev => [...prev, msg]);
          if (sideTabRef.current !== 'chat') setChatUnread(n => n + 1);
        } else if (msg.type === 'cursor') {
          setRemoteCursors(prev => ({ ...prev, [msg.name]: msg }));
        } else if (msg.type === 'sync-complete') {
          seedIfNeeded(msg.updates);
          if (msg.updates > 300) maybeCompactRef.current && maybeCompactRef.current();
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
      wsRef.current.send(JSON.stringify({
        type: 'join', room: doc.id, name: myName, color: myColor.current,
        share: shareRef.current?.docId === doc.id ? shareRef.current.token : '',
        token: authToken
      }));
    }
  }, [wsStatus, doc?.id, myName, authToken]);

  useEffect(() => {
    let name = localStorage.getItem('livedoc-name');
    if (!name) {
      name = window.prompt('Your name for LiveDoc:', '') || 'Guest';
      localStorage.setItem('livedoc-name', name);
    }
    setMyName(name);
  }, []);

  useEffect(() => {
    if (doc) {
      setTitle(doc.title || 'Untitled');
      setLanguage(doc.language || 'java');
      setPermission(doc.permission || 'edit');
    }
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
    syncInfoRef.current = { docId: docRef.current?.id, count: updateCount };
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
    if (syncInfoRef.current?.docId === currentDoc.id) seedIfNeeded(syncInfoRef.current.count);
  };

  useEffect(() => {
    docRef.current = doc;
    setupYjs();
  }, [doc?.id]);

  const buildPrompt = (question) => {
    const editor = editorRef.current;
    let selected = '';
    if (editor) {
      const sel = editor.getSelection();
      if (sel && !sel.isEmpty()) {
        selected = editor.getModel().getValueInRange(sel);
      }
    }
    if (selected) {
      return question + '\n\nSelected code:\n```' + language + '\n' + selected + '\n```';
    }
    if (content) {
      return question + '\n\nCurrent document:\n```' + language + '\n' + content.slice(0, 4000) + '\n```';
    }
    return question;
  };

  const askAi = async (promptOverride) => {
    const question = (promptOverride || aiPrompt).trim();
    if (!question || aiBusy) return;
    const prompt = buildPrompt(question);
    setAiBusy(true);
    setAiAnswer('');
    try {
      const res = await fetch('http://localhost:8080/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ prompt })
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const piece = decoder.decode(value, { stream: true });
        setAiAnswer(prev => prev + piece);
      }
    } catch (err) {
      setAiAnswer('AI request failed: ' + err.message + ' (is the backend and Ollama running?)');
    } finally {
      setAiBusy(false);
    }
  };

  const extractCode = (text) => {
    const match = text.match(/```[a-zA-Z#+-]*\n([\s\S]*?)```/);
    return match ? match[1].trimEnd() : null;
  };

  const insertAiCode = () => {
    const code = extractCode(aiAnswer);
    const editor = editorRef.current;
    if (!code || !editor) return;
    const selection = editor.getSelection();
    editor.executeEdits('ai-insert', [{
      range: selection,
      text: code,
      forceMoveMarkers: true
    }]);
    editor.focus();
  };

  const toggleHistory = async () => {
    if (!showHistory && doc?.id) {
      try {
        const res = await fetch(`http://localhost:8080/api/docs/${doc.id}/versions`, { headers: authHeaders() });
        setVersions(await res.json());
      } catch (err) {
        setVersions([]);
      }
    }
    setShowHistory(!showHistory);
  };

  const viewDiff = async (v) => {
    try {
      const res = await fetch(`http://localhost:8080/api/docs/${doc.id}/versions/${v.id}`, { headers: authHeaders() });
      if (!res.ok) throw new Error('Could not load version');
      const snap = await res.json();
      setDiffVersion({ id: v.id, version: v.version, content: snap.content || '' });
    } catch (err) {
      showToast(err.message);
    }
  };

  const restoreVersion = (versionId, versionNum) => {
    setConfirmModal({
      title: 'Restore version ' + versionNum,
      message: 'Current text will be replaced in the editor. Save afterwards to keep it.',
      confirmLabel: 'Restore',
      danger: false,
      onConfirm: () => doRestore(versionId)
    });
  };

  const doRestore = async (versionId) => {
    try {
      const res = await fetch(`http://localhost:8080/api/docs/${doc.id}/versions/${versionId}`, { headers: authHeaders() });
      const snap = await res.json();
      const ydoc = ydocRef.current;
      if (ydoc) {
        const ytext = ydoc.getText('content');
        ydoc.transact(() => {
          ytext.delete(0, ytext.length);
          ytext.insert(0, snap.content || '');
        });
      }
      setTitle(snap.title || 'Untitled');
      setLanguage(snap.language || 'java');
      setShowHistory(false);
    } catch (err) {
      showToast('Restore failed: ' + err.message);
    }
  };

  const doAuth = async () => {
    setAuthError('');
    try {
      const res = await fetch('http://localhost:8080/api/auth/' + authMode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword, name: authName })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auth failed');
      localStorage.setItem('livedoc-token', data.token);
      localStorage.setItem('livedoc-name', data.name);
      window.location.reload();
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const logout = () => {
    localStorage.removeItem('livedoc-token');
    window.location.reload();
  };

  const deleteDocument = (e, d) => {
    e.stopPropagation();
    setConfirmModal({
      title: 'Delete document',
      message: 'Delete "' + d.title + '" forever? This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => doDelete(d)
    });
  };

  const doDelete = async (d) => {
    try {
      const res = await fetch('http://localhost:8080/api/docs/' + d.id, {
        method: 'DELETE',
        headers: authHeaders()
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Delete failed');
        return;
      }
      if (doc?.id === d.id) {
        const remaining = docList.filter(x => x.id !== d.id);
        if (remaining.length > 0) openDocument(remaining[0].id);
      }
      refreshList();
    } catch (err) {
      showToast('Delete failed: ' + err.message);
    }
  };

  const downloadDocument = () => {
    const extensions = {
      java: 'java', python: 'py', javascript: 'js', typescript: 'ts',
      c: 'c', cpp: 'cpp', csharp: 'cs', php: 'php', go: 'go', rust: 'rs',
      html: 'html', css: 'css', sql: 'sql', markdown: 'md', plaintext: 'txt'
    };
    const ext = extensions[language] || 'txt';
    const safeTitle = (title || 'Untitled').replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'Untitled';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeTitle + '.' + ext;
    a.click();
    URL.revokeObjectURL(url);
  };

  const createShareLink = async (perm) => {
    try {
      const res = await fetch(`http://localhost:8080/api/docs/${doc.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ permission: perm })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Share failed');
      setShareLink(window.location.origin + window.location.pathname +
        '?doc=' + doc.id + '&share=' + data.token);
    } catch (err) {
      showToast(err.message);
    }
  };

  const runCode = async () => {
    if (runBusy) return;
    setRunBusy(true);
    setRunOutput({ output: 'Running...', exitCode: null, timeMs: null });
    try {
      const res = await fetch('http://localhost:8080/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ language, code: content })
      });
      const text = await res.text();
      let data = {};
      try { data = JSON.parse(text); } catch {}
      if (!res.ok) throw new Error(data.error || ('Server said ' + res.status + (res.status === 403 ? ' - try logging out and back in' : '')));
      setRunOutput(data);
    } catch (err) {
      setRunOutput({ output: 'Run failed: ' + err.message, exitCode: -1, timeMs: null });
    } finally {
      setRunBusy(false);
    }
  };

  const openSideTab = (tab) => {
    setSideTab(tab);
    sideTabRef.current = tab;
    if (tab === 'chat') setChatUnread(0);
    if (tab === 'comments') loadComments();
  };

  const sendChat = () => {
    const message = chatInput.trim();
    if (!message || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: 'chat', message }));
    setChatMessages(prev => [...prev, {
      name: myName, color: myColor.current, message, ts: Date.now(), mine: true
    }]);
    setChatInput('');
  };

  const loadComments = async () => {
    if (!doc?.id) return;
    try {
      const res = await fetch('http://localhost:8080/api/docs/' + doc.id + '/comments', {
        headers: { ...authHeaders() }
      });
      if (res.ok) setComments(await res.json());
    } catch {}
  };

  const addComment = async () => {
    const text = commentInput.trim();
    if (!text || !doc?.id) return;
    const line = editorRef.current?.getPosition()?.lineNumber || 1;
    try {
      const res = await fetch('http://localhost:8080/api/docs/' + doc.id + '/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ line, author: myName, text })
      });
      if (!res.ok) throw new Error('Could not add comment');
      setCommentInput('');
      loadComments();
      showToast('Comment added on line ' + line);
    } catch (err) {
      showToast(err.message);
    }
  };

  const deleteComment = async (commentId) => {
    if (!doc?.id) return;
    try {
      await fetch('http://localhost:8080/api/docs/' + doc.id + '/comments/' + commentId, {
        method: 'DELETE',
        headers: { ...authHeaders() }
      });
      loadComments();
    } catch {}
  };

  const jumpToLine = (line) => {
    if (!editorRef.current) return;
    editorRef.current.revealLineInCenter(line);
    editorRef.current.setPosition({ lineNumber: line, column: 1 });
    editorRef.current.focus();
  };

  useEffect(() => {
    setChatMessages([]);
    setChatUnread(0);
    loadComments();
  }, [doc?.id]);

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (saveRef.current) saveRef.current();
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        if (runRef.current) runRef.current();
      } else if (mod && e.key === '`') {
        e.preventDefault();
        setShowTerminal(prev => !prev);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const action = editorRef.current?.getAction('editor.action.formatDocument');
        if (action) action.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadProjects = async () => {
    try {
      const res = await fetch('http://localhost:8080/api/projects', { headers: authHeaders() });
      if (res.ok) setProjects(await res.json());
    } catch {}
  };

  useEffect(() => { loadProjects(); }, [authToken]);

  const createProject = async () => {
    const name = projectNameInput.trim();
    if (!name) return;
    try {
      const res = await fetch('http://localhost:8080/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error('Could not create project');
      const project = await res.json();
      setProjectNameInput('');
      setShowProjectForm(false);
      setExpandedProject(project.id);
      loadProjects();
      showToast('Project "' + name + '" created');
    } catch (err) {
      showToast(err.message);
    }
  };

  const deleteProject = (project) => {
    setConfirmModal({
      title: 'Delete project',
      message: 'Delete "' + project.name + '" and all its files forever?',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          const res = await fetch('http://localhost:8080/api/projects/' + project.id, {
            method: 'DELETE',
            headers: authHeaders()
          });
          if (!res.ok) throw new Error('Delete failed');
          loadProjects();
          refreshList();
          showToast('Project deleted');
        } catch (err) {
          showToast(err.message);
        }
      }
    });
  };

  const languageForPath = (path) => {
    const ext = (path.split('.').pop() || '').toLowerCase();
    const map = { java: 'java', py: 'python', js: 'javascript', ts: 'typescript',
      c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', php: 'php',
      html: 'html', css: 'css', sql: 'sql', json: 'json', md: 'markdown', txt: 'plaintext' };
    return map[ext] || 'plaintext';
  };

  const createFile = async (project) => {
    const path = filePathInput.trim().replace(/^\/+/, '');
    if (!path) return;
    const title = path.split('/').pop();
    try {
      const res = await fetch('http://localhost:8080/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          title, content: '', projectId: project.id, filePath: path,
          language: languageForPath(path)
        })
      });
      if (!res.ok) throw new Error('Could not create file');
      const data = await res.json();
      setFilePathInput('');
      refreshList();
      loadProjects();
      openDocument(data.id);
    } catch (err) {
      showToast(err.message);
    }
  };

  const closeTab = (e, tabId) => {
    e.stopPropagation();
    setOpenTabs(prev => prev.filter(t => t.id !== tabId));
  };

  useEffect(() => {
    if (!showTerminal || !terminalDivRef.current) return;
    const term = new Terminal({
      fontSize: 13,
      fontFamily: "'JetBrains Mono', Consolas, monospace",
      theme: { background: '#0d0f14', foreground: '#d7deeb', cursor: '#7c6cff' },
      cursorBlink: true
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(terminalDivRef.current);
    fit.fit();
    termInstanceRef.current = term;

    const token = localStorage.getItem('livedoc-token') || '';
    const projectId = doc?.projectId || '';
    const ws = new WebSocket(
      'ws://localhost:8080/ws/terminal?token=' + encodeURIComponent(token) +
      '&projectId=' + encodeURIComponent(projectId));
    termWsRef.current = ws;
    ws.onmessage = (e) => term.write(e.data);
    ws.onclose = () => term.write('\r\n[Disconnected]\r\n');
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data);
    });
    term.focus();

    const onResize = () => fit.fit();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      ws.close();
      term.dispose();
      termInstanceRef.current = null;
      termWsRef.current = null;
    };
  }, [showTerminal]);

  const handleNew = async () => {
    let maxNum = 0;
    docList.forEach((d) => {
      const m = /^Untitled(?: (\d+))?$/.exec((d.title || '').trim());
      if (m) maxNum = Math.max(maxNum, m[1] ? parseInt(m[1], 10) : 1);
    });
    const title = 'Untitled ' + (maxNum + 1);
    const res = await fetch('http://localhost:8080/api/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ title, content: '' })
    });
    const data = await res.json();
    setDoc(data);
    setContent(data.content);
    refreshList();
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveStatus('');
    try {
      const res = await fetch(`http://localhost:8080/api/docs/${doc.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ ...doc, title, content, language })
      });
      if (!res.ok) throw new Error('Server said ' + res.status);
      const data = await res.json();
      setDoc(data);
      setSaveStatus('Saved \u2713 ' + new Date().toLocaleTimeString());
      setTimeout(() => setSaveStatus(''), 4000);
    } catch (err) {
      setSaveStatus('Save failed: ' + err.message + ' (backend running?)');
    } finally {
      setSaving(false);
    }
  };

  if (!authToken && !new URLSearchParams(window.location.search).get('share')) return (
    <div style={{ padding: '40px', color: 'white', background: '#1e1e1e', height: '100vh', fontFamily: 'sans-serif', textAlign: 'center' }}>
      <h1>LiveDoc</h1>
      <p style={{ color: '#aaa' }}>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '320px', margin: '20px auto' }}>
        {authMode === 'register' && (
          <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Your name"
            style={{ padding: '10px', background: '#2a2a2a', color: 'white', border: '1px solid #555', borderRadius: '4px' }} />
        )}
        <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email" type="email"
          style={{ padding: '10px', background: '#2a2a2a', color: 'white', border: '1px solid #555', borderRadius: '4px' }} />
        <input value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password (6+ characters)" type="password"
          onKeyDown={(e) => { if (e.key === 'Enter') doAuth(); }}
          style={{ padding: '10px', background: '#2a2a2a', color: 'white', border: '1px solid #555', borderRadius: '4px' }} />
        <button onClick={doAuth}
          style={{ padding: '10px', background: '#007acc', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px' }}>
          {authMode === 'login' ? 'Log in' : 'Register'}
        </button>
        {authError && <p style={{ color: '#ef5350', margin: 0 }}>{authError}</p>}
        <button onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
          style={{ background: 'none', border: 'none', color: '#64b5f6', cursor: 'pointer' }}>
          {authMode === 'login' ? 'No account? Register' : 'Already have an account? Log in'}
        </button>
      </div>
    </div>
  );

  if (!doc) return (
    <div style={{ padding: '20px', color: 'white', background: '#1e1e1e', height: '100vh', fontFamily: 'sans-serif' }}>
      {loadError ? (
        <div>
          <p style={{ color: '#ef5350' }}>{loadError}</p>
          <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', cursor: 'pointer' }}>Retry</button>
        </div>
      ) : (
        <p>Loading from database...</p>
      )}
    </div>
  );

  maybeCompactRef.current = () => {
    const docId = new URLSearchParams(window.location.search).get('doc');
    const token = localStorage.getItem('livedoc-token');
    if (!docId || !token || !ydocRef.current) return;
    if (window.__compactedDocs && window.__compactedDocs.has(docId)) return;
    window.__compactedDocs = window.__compactedDocs || new Set();
    window.__compactedDocs.add(docId);
    setTimeout(async () => {
      try {
        const update = Y.encodeStateAsUpdate(ydocRef.current);
        let binary = '';
        const chunk = 8192;
        for (let i = 0; i < update.length; i += chunk) {
          binary += String.fromCharCode.apply(null, update.subarray(i, i + chunk));
        }
        const res = await fetch('http://localhost:8080/api/docs/' + docId + '/snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ updateBase64: btoa(binary) })
        });
        if (res.ok) {
          const data = await res.json();
          console.log('LiveDoc compaction:', data.before, 'updates ->', data.after);
        }
      } catch (err) {
        console.log('Compaction skipped:', err.message);
      }
    }, 1500);
  };
  saveRef.current = handleSave;
  runRef.current = runCode;

  return (
    <div className="app">
      <aside className={'sidebar' + (sidebarOpen ? ' open' : '')}>
        <div className="logo">Live<span>Doc</span></div>
        <button className="new-doc-btn" onClick={handleNew}>+ New Document</button>
        <div className="doc-list projects-list">
          <div className="doc-list-label">
            Projects
            <button className="mini-btn" onClick={() => setShowProjectForm(!showProjectForm)}>+ New</button>
          </div>
          {showProjectForm && (
            <div className="inline-form">
              <input
                value={projectNameInput}
                onChange={(e) => setProjectNameInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') createProject(); }}
                placeholder="Project name..."
                autoFocus
              />
              <button className="mini-btn primary" onClick={createProject}>Create</button>
            </div>
          )}
          {projects.map(project => (
            <div key={project.id} className="project-block">
              <div
                className={'project-row' + (expandedProject === project.id ? ' expanded' : '')}
                onClick={() => setExpandedProject(expandedProject === project.id ? null : project.id)}
              >
                <span className="project-arrow">{expandedProject === project.id ? '▾' : '▸'}</span>
                <span className="doc-title">{project.name}</span>
                <span className="doc-ver">{project.fileCount} files</span>
                <span
                  className="doc-delete"
                  title="Delete project"
                  onClick={(e) => { e.stopPropagation(); deleteProject(project); }}
                >✕</span>
              </div>
              {expandedProject === project.id && (
                <div className="file-tree">
                  {docList
                    .filter(d => d.projectId === project.id)
                    .sort((a, b) => (a.filePath || '').localeCompare(b.filePath || ''))
                    .map(d => {
                      const parts = (d.filePath || d.title).split('/');
                      const folder = parts.slice(0, -1).join('/');
                      const depth = parts.length - 1;
                      return (
                        <button
                          key={d.id}
                          onClick={() => openDocument(d.id)}
                          className={'doc-item file-item' + (doc?.id === d.id ? ' active' : '')}
                          style={{ paddingLeft: (12 + depth * 14) + 'px' }}
                          title={d.filePath}
                        >
                          <span className="doc-title">
                            {folder && <span className="file-folder">{folder}/</span>}
                            {parts[parts.length - 1]}
                          </span>
                          <span
                            className="doc-delete"
                            title="Delete file"
                            onClick={(e) => deleteDocument(e, d)}
                          >✕</span>
                        </button>
                      );
                    })}
                  <div className="inline-form">
                    <input
                      value={filePathInput}
                      onChange={(e) => setFilePathInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') createFile(project); }}
                      placeholder="src/Main.java"
                    />
                    <button className="mini-btn primary" onClick={() => createFile(project)}>Add file</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="doc-list">
          <div className="doc-list-label">Documents</div>
          {docList.filter(d => !d.projectId).map(d => (
            <button
              key={d.id}
              onClick={() => openDocument(d.id)}
              className={'doc-item' + (doc?.id === d.id ? ' active' : '')}
            >
              <span className="doc-title">{d.title}</span>
              <span className="doc-ver">v{d.version}</span>
              <span
                className="doc-delete"
                title="Delete document"
                onClick={(e) => deleteDocument(e, d)}
              >✕</span>
            </button>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className="user-chip">
            <span className="avatar" style={{ background: myColor.current }}>
              {(myName || '?').slice(0, 2).toUpperCase()}
            </span>
            {myName}
          </div>
          <button className="logout-btn" onClick={logout}>Log out</button>
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <button className="btn hamburger" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
          <input
            className="title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document name"
          />
          <span className="version-badge">v{doc.version || 0}</span>
          {saveStatus && (
            <span className={'save-status ' + (saveStatus.startsWith('Saved') ? 'ok' : 'err')}>
              {saveStatus}
            </span>
          )}
          <div className="topbar-spacer" />
          <div className="presence">
            <div className="presence-avatars">
              {people.map((person, i) => (
                <span key={i} className="avatar" title={person.name} style={{ background: person.color }}>
                  {person.name.slice(0, 2).toUpperCase()}
                </span>
              ))}
            </div>
            <span className="conn">
              <span className={'conn-dot' + (wsStatus === 'connected' ? ' on' : '')} />
              {wsStatus}{roomCount !== null ? ` \u00b7 ${roomCount} in room` : ''}
            </span>
          </div>
          {permission === 'view' && <span className="version-badge">View only</span>}
          {permission === 'owner' && (
            <button className={'btn' + (showShare ? ' active' : '')} onClick={() => { setShowShare(!showShare); setShareLink(''); }}>Share</button>
          )}
          <button
            className={'btn' + (showTerminal ? ' active' : '')}
            title="Toggle terminal (Ctrl+`)"
            onClick={() => setShowTerminal(!showTerminal)}
          >
            Terminal
          </button>
          <button
            className={'btn' + (autocompleteOn ? ' active' : '')}
            title="AI ghost-text autocomplete"
            onClick={() => {
              const next = !autocompleteOn;
              setAutocompleteOn(next);
              autocompleteRef.current = next;
            }}
          >
            Autocomplete: {autocompleteOn ? 'On' : 'Off'}
          </button>
          <button
            className="btn"
            onClick={runCode}
            disabled={runBusy || !['java', 'python', 'javascript'].includes(language)}
            title={['java', 'python', 'javascript'].includes(language) ? 'Run code in sandbox' : 'Run supports Java, Python, JavaScript'}
          >
            {runBusy ? 'Running...' : '\u25b6 Run'}
          </button>
          <button className="btn" onClick={downloadDocument}>Download</button>
          <button className="btn" onClick={toggleHistory}>
            {showHistory ? 'Hide history' : 'History'}
          </button>
          <button className="btn primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>

        {showShare && (
          <div className="history-panel">
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', padding: '8px 0' }}>
              <button className="btn" onClick={() => createShareLink('view')}>Create view-only link</button>
              <button className="btn" onClick={() => createShareLink('edit')}>Create edit link</button>
              {shareLink && (
                <>
                  <input readOnly value={shareLink} onFocus={(e) => e.target.select()}
                    style={{ flex: 1, background: '#0d0f14', border: '1px solid #2c3242', borderRadius: '8px', padding: '9px 11px', color: '#dbe2f0', fontSize: '13px' }} />
                  <button className="btn primary" onClick={() => navigator.clipboard.writeText(shareLink)}>Copy</button>
                </>
              )}
            </div>
          </div>
        )}

        {showHistory && (
          <div className="history-panel">
            {versions.length === 0 ? (
              <p className="history-empty">No saved versions yet. Click Save to create one.</p>
            ) : versions.map(v => (
              <div key={v.id} className="history-row">
                <span>v{v.version} — {v.title} ({v.language}, {v.chars} chars) · {v.createdAt}</span>
                <button className="restore-btn" onClick={() => viewDiff(v)}>
                  Diff
                </button>
                <button className="restore-btn" onClick={() => restoreVersion(v.id, v.version)}>
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}

        {openTabs.length > 0 && (
          <div className="tabs-bar">
            {openTabs.map(tab => (
              <button
                key={tab.id}
                className={'tab-item' + (doc?.id === tab.id ? ' active' : '')}
                onClick={() => openDocument(tab.id)}
                title={tab.filePath || tab.title}
              >
                <span>{tab.title}</span>
                <span className="tab-close" onClick={(e) => closeTab(e, tab.id)}>✕</span>
              </button>
            ))}
          </div>
        )}

        <div className="workspace">
          <div className="editor-wrap">
            <div className="editor-frame">
              <Editor
                height="100%"
                language={language}
                onMount={(editor, monaco) => {
                  editorRef.current = editor;
                  monacoRef.current = monaco;
              if (!window.__livedocCompletionRegistered) {
                window.__livedocCompletionRegistered = true;
                const langs = ['java','python','javascript','typescript','c','cpp','csharp','go','rust','php','html','css','sql','json','markdown','plaintext'];
                langs.forEach((lang) => {
                  monaco.languages.registerInlineCompletionsProvider(lang, {
                    provideInlineCompletions: async (model, position, context, token) => {
                      if (!autocompleteRef.current) return { items: [] };
                      if (!localStorage.getItem('livedoc-token')) return { items: [] };
                      await new Promise((r) => setTimeout(r, 700));
                      if (token.isCancellationRequested) return { items: [] };
                      const prefix = model.getValueInRange({
                        startLineNumber: 1, startColumn: 1,
                        endLineNumber: position.lineNumber, endColumn: position.column
                      });
                      if (!prefix.trim()) return { items: [] };
                      const suffix = model.getValueInRange({
                        startLineNumber: position.lineNumber, startColumn: position.column,
                        endLineNumber: model.getLineCount(),
                        endColumn: model.getLineMaxColumn(model.getLineCount())
                      });
                      try {
                        const res = await fetch('http://localhost:8080/api/ai/complete', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: 'Bearer ' + localStorage.getItem('livedoc-token')
                          },
                          body: JSON.stringify({ prefix, suffix, language: model.getLanguageId() })
                        });
                        if (!res.ok || token.isCancellationRequested) return { items: [] };
                        const data = await res.json();
                        const text = (data.completion || '').replace(/\s+$/, '');
                        if (!text) return { items: [] };
                        return {
                          items: [{
                            insertText: text,
                            range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column)
                          }]
                        };
                      } catch {
                        return { items: [] };
                      }
                    },
                    freeInlineCompletions: () => {}
                  });
                });
              }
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
                options={{
                  fontSize: 14,
                inlineSuggest: { enabled: true },
                  lineHeight: 22,
                  padding: { top: 14 },
                  minimap: { enabled: true },
                  smoothScrolling: true,
                  cursorBlinking: 'smooth',
                  renderLineHighlight: 'all',
                  scrollBeyondLastLine: false,
                  readOnly: permission === 'view'
                }}
              />
            </div>
          </div>

          <div className="side-panel">
            <div className="side-tabs">
              <button className={'side-tab' + (sideTab === 'ai' ? ' active' : '')} onClick={() => openSideTab('ai')}>AI</button>
              <button className={'side-tab' + (sideTab === 'chat' ? ' active' : '')} onClick={() => openSideTab('chat')}>
                Chat{chatUnread > 0 ? ' (' + chatUnread + ')' : ''}
              </button>
              <button className={'side-tab' + (sideTab === 'comments' ? ' active' : '')} onClick={() => openSideTab('comments')}>Comments</button>
            </div>
          <div className="ai-panel" style={{ display: sideTab === 'ai' ? 'flex' : 'none' }}>
            <div className="ai-header">
              <div className="ai-title"><span className="spark">✦</span> AI Pair Programmer</div>
              <select
                className="lang-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="java">Java</option>
                <option value="python">Python</option>
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
                <option value="c">C</option>
                <option value="cpp">C++</option>
                <option value="csharp">C#</option>
                <option value="php">PHP</option>
                <option value="go">Go</option>
                <option value="rust">Rust</option>
                <option value="html">HTML</option>
                <option value="css">CSS</option>
                <option value="sql">SQL</option>
                <option value="markdown">Markdown (notes)</option>
                <option value="plaintext">Plain text (notepad)</option>
              </select>
            </div>
            <div className="ai-actions">
              <button className="chip-btn" onClick={() => askAi('Explain this code simply, step by step.')} disabled={aiBusy}>
                Explain selection
              </button>
              <button className="chip-btn" onClick={() => askAi('Find bugs or problems in this code. List each problem and how to fix it.')} disabled={aiBusy}>
                Find bugs
              </button>
            </div>
            <div className={'ai-answer' + (aiAnswer ? '' : ' empty')}>
              {aiAnswer || 'Select some code and ask, or type a question below. Answers stream here.'}
            </div>
            {aiAnswer && extractCode(aiAnswer) && !aiBusy && (
              <button className="insert-btn" onClick={insertAiCode}>
                Insert code into document
              </button>
            )}
            <div className="ai-ask-row">
              <input
                className="ai-input"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') askAi(); }}
                placeholder="Ask the AI pair programmer..."
              />
              <button className="ask-btn" onClick={() => askAi()} disabled={aiBusy}>
                {aiBusy ? 'Thinking...' : 'Ask'}
              </button>
            </div>
          </div>

          {sideTab === 'chat' && (
            <div className="chat-panel">
              <div className="chat-messages">
                {chatMessages.length === 0 && (
                  <div className="chat-empty">No messages yet. Say hello to the room.</div>
                )}
                {chatMessages.map((m, i) => (
                  <div key={i} className={'chat-msg' + (m.mine ? ' mine' : '')}>
                    <div className="chat-msg-head">
                      <span className="chat-dot" style={{ background: m.color }}></span>
                      <span className="chat-name">{m.name}</span>
                      <span className="chat-time">{new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="chat-text">{m.message}</div>
                  </div>
                ))}
              </div>
              <div className="chat-input-row">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') sendChat(); }}
                  placeholder="Message the room..."
                />
                <button className="ask-btn" onClick={sendChat}>Send</button>
              </div>
            </div>
          )}

          {sideTab === 'comments' && (
            <div className="chat-panel">
              <div className="chat-messages">
                {comments.length === 0 && (
                  <div className="chat-empty">No comments yet. Put your cursor on a line and add one below.</div>
                )}
                {comments.map((c) => (
                  <div key={c.id} className="comment-card">
                    <div className="chat-msg-head">
                      <button className="comment-line" onClick={() => jumpToLine(c.line)}>Line {c.line}</button>
                      <span className="chat-name">{c.author}</span>
                      <button className="comment-delete" title="Delete comment" onClick={() => deleteComment(c.id)}>✕</button>
                    </div>
                    <div className="chat-text">{c.text}</div>
                  </div>
                ))}
              </div>
              <div className="chat-input-row">
                <input
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') addComment(); }}
                  placeholder="Comment on current line..."
                />
                <button className="ask-btn" onClick={addComment}>Add</button>
              </div>
            </div>
          )}
          </div>
        </div>

      {showTerminal && (
        <div className="terminal-drawer">
          <div className="run-panel-header">
            <span>Terminal — sandbox{doc?.projectId ? ' · project files copied in' : ''}</span>
            <button className="logout-btn" onClick={() => setShowTerminal(false)}>Close</button>
          </div>
          <div className="terminal-body" ref={terminalDivRef}></div>
        </div>
      )}

      {runOutput && (
        <div className="run-panel">
          <div className="run-panel-header">
            <span>
              Output
              {runOutput.exitCode !== null && (
                <span className={runOutput.exitCode === 0 ? 'run-ok' : 'run-err'}>
                  {' '}· exit {runOutput.exitCode}
                </span>
              )}
              {runOutput.timeMs !== null && <span className="run-time"> · {runOutput.timeMs} ms</span>}
            </span>
            <button className="logout-btn" onClick={() => setRunOutput(null)}>Close</button>
          </div>
          <pre className="run-output">{runOutput.output}</pre>
        </div>
      )}
      </div>


      {diffVersion && (
        <div className="modal-overlay" onClick={() => setDiffVersion(null)}>
          <div className="diff-modal" onClick={(e) => e.stopPropagation()}>
            <div className="diff-header">
              <h3>Version {diffVersion.version} → Current</h3>
              <span className="diff-legend">
                <span className="diff-del">removed</span>
                <span className="diff-add">added</span>
              </span>
            </div>
            <div className="diff-body">
              <DiffEditor
                height="100%"
                language={language}
                original={diffVersion.content}
                modified={content}
                theme="vs-dark"
                options={{
                  readOnly: true,
                  renderSideBySide: true,
                  minimap: { enabled: false },
                  fontSize: 13,
                  scrollBeyondLastLine: false
                }}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setDiffVersion(null)}>Close</button>
              <button
                className="btn primary"
                onClick={() => { const v = diffVersion; setDiffVersion(null); restoreVersion(v.id, v.version); }}
              >
                Restore version {diffVersion.version}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmModal && (
        <div className="modal-overlay" onClick={() => setConfirmModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{confirmModal.title}</h3>
            <p>{confirmModal.message}</p>
            <div className="modal-actions">
              <button className="btn" onClick={() => setConfirmModal(null)}>Cancel</button>
              <button
                className={'btn ' + (confirmModal.danger ? 'danger' : 'primary')}
                onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export default App;