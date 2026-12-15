import { useState, useEffect, useRef } from 'react';
import Editor, { loader, DiffEditor } from '@monaco-editor/react';
import './App.css';
import * as monaco from 'monaco-editor';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
import Tesseract from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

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
  const [bottomTab, setBottomTab] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameInput, setRenameInput] = useState('');
  const startRename = (d) => {
    setRenameTarget(d);
    setRenameInput(d.filePath || d.title || '');
  };
  const submitRename = async () => {
    if (!renameTarget || !renameInput.trim()) return;
    try {
      const res = await fetch('http://localhost:8080/api/docs/' + renameTarget.id + '/rename', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ name: renameInput.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('Rename failed (' + res.status + ')'));
      setDocList(prev => prev.map(d => d.id === renameTarget.id
        ? { ...d, title: data.title, filePath: data.filePath || d.filePath } : d));
      setOpenTabs(prev => prev.map(t => t.id === renameTarget.id
        ? { ...t, title: data.title, filePath: data.filePath || t.filePath } : t));
      if (doc?.id === renameTarget.id) {
        setTitle(data.title);
        setDoc(prev => prev ? { ...prev, title: data.title, filePath: data.filePath || prev.filePath } : prev);
      }
      setRenameTarget(null);
      showToast('Renamed to ' + data.title);
    } catch (err) {
      showToast(err.message);
    }
  };
  const [bottomHeight, setBottomHeight] = useState(
    () => parseInt(localStorage.getItem('livedoc-bottom-height') || '300', 10));
  const startBottomResize = (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = bottomHeight;
    const onMove = (moveEvent) => {
      const next = Math.max(120, Math.min(window.innerHeight - 200,
        startHeight + (startY - moveEvent.clientY)));
      setBottomHeight(next);
      localStorage.setItem('livedoc-bottom-height', String(next));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  const toggleBottomTab = (tab) => {
    setBottomTab(prev => {
      const next = prev === tab ? null : tab;
      setShowTerminal(next === 'terminal');
      return next;
    });
  };
  const terminalDivRef = useRef(null);
  const termInstanceRef = useRef(null);
  const termWsRef = useRef(null);
  const importInputRef = useRef(null);
  const importFolderRef = useRef(null);
  const [githubUrl, setGithubUrl] = useState('');
  const [githubBusy, setGithubBusy] = useState(false);
  const [showGithub, setShowGithub] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [commitMessage, setCommitMessage] = useState('Update from LiveDoc');
  const [pdfView, setPdfView] = useState('editor');
  const pdfContainerRef = useRef(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const pdfDocRef = useRef(null);
  const pdfCanvasRefs = useRef([]);
  const [overlays, setOverlays] = useState([]);
  const [overlayMode, setOverlayMode] = useState(false);
  const [overlaySize, setOverlaySize] = useState(12);
  const [imageUrl, setImageUrl] = useState('');
  const [imageEditPrompt, setImageEditPrompt] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [brushSize, setBrushSize] = useState(18);
  const imageRef = useRef(null);
  const maskCanvasRef = useRef(null);
  const drawingRef = useRef(false);
  const maskHistoryRef = useRef([]);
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
    setAiAnswer('Reviewing your code... (local AI, first answer can take 20-60 seconds)');
    try {
      const res = await fetch('http://localhost:8080/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ prompt })
      });
      if (!res.ok) throw new Error('Backend returned ' + res.status);
      setAiAnswer('');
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

  const reviewCode = async () => {
    if (aiBusy || !content.trim()) return;
    const numbered = content.split('\n')
      .map((line, i) => (i + 1) + ': ' + line)
      .join('\n')
      .slice(0, 8000);
    const prompt = 'You are a senior code reviewer. Review this ' + language + ' code.\n'
      + 'List findings only, most serious first. Use exactly this format per finding:\n'
      + '[HIGH|MEDIUM|LOW] Line N: problem in one sentence. Fix: how to fix in one sentence.\n'
      + 'Check: bugs, null/edge cases, security, performance, readability. '
      + 'If code is good, say "No serious issues found" and list at most 2 small improvements. '
      + 'Do not rewrite the whole code.\n\nCode:\n' + numbered;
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
        setAiAnswer(prev => prev + decoder.decode(value, { stream: true }));
      }
    } catch (err) {
      setAiAnswer('Review failed: ' + err.message + ' (is Ollama running?)');
    } finally {
      setAiBusy(false);
    }
  };

  const renderAiAnswer = () => {
    if (!aiAnswer) return 'Select some code and ask, or type a question below. Answers stream here.';
    return aiAnswer.split('\n').map((line, i) => {
      const match = line.match(/Line (\d+)/);
      if (!match) return <div key={i}>{line || '\u00a0'}</div>;
      return (
        <div
          key={i}
          className="ai-finding"
          title="Click to jump to line"
          onClick={() => jumpToLine(parseInt(match[1], 10))}
        >{line}</div>
      );
    });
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
    setBottomTab('output');
    setShowTerminal(false);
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
        toggleBottomTab('terminal');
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

  const extractPdfText = async (file) => {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      let text = '';
      let lastY = null;
      for (const item of textContent.items) {
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2) text += '\n';
        text += item.str + ' ';
        lastY = y;
      }
      let pageText = text.trim();
      if (pageText.length < 50) {
        showToast('Page ' + pageNum + ' looks scanned — running OCR...');
        try {
          const viewport = page.getViewport({ scale: 3 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          const result = await Tesseract.recognize(canvas, 'eng', {
            tessedit_pageseg_mode: '6',
            preserve_interword_spaces: '1'
          });
          const ocrText = (result.data.text || '').trim();
          if (ocrText.length > pageText.length) pageText = ocrText;
        } catch (err) {
          console.log('OCR failed on page ' + pageNum, err.message);
        }
      }
      pages.push('## Page ' + pageNum + '\n\n' + pageText);
    }
    return '# ' + file.name.replace(/\.pdf$/i, '') + '\n\n' + pages.join('\n\n---\n\n');
  };

  const exportPdf = () => {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const margin = 52;
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const maxWidth = pageWidth - margin * 2;
    let y = margin;

    const ensureSpace = (needed) => {
      if (y + needed > pageHeight - margin) {
        pdf.addPage();
        y = margin;
      }
    };

    const renderMarkdownLine = (rawLine) => {
      const line = rawLine.replace(/\*\*(.+?)\*\*/g, '$1');
      if (/^---+$/.test(line.trim())) {
        ensureSpace(18);
        pdf.setDrawColor(180);
        pdf.line(margin, y, pageWidth - margin, y);
        y += 18;
        return;
      }
      const heading = /^(#{1,3})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1].length;
        const size = level === 1 ? 19 : level === 2 ? 15 : 13;
        ensureSpace(size + 16);
        y += level === 1 ? 6 : 10;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(size);
        const wrapped = pdf.splitTextToSize(heading[2], maxWidth);
        for (const part of wrapped) {
          ensureSpace(size + 6);
          pdf.text(part, margin, y);
          y += size + 5;
        }
        y += 6;
        return;
      }
      if (!line.trim()) {
        y += 8;
        return;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11.5);
      const wrapped = pdf.splitTextToSize(line, maxWidth);
      for (const part of wrapped) {
        ensureSpace(17);
        pdf.text(part, margin, y);
        y += 16.5;
      }
    };

    (content || '').split('\n').forEach(renderMarkdownLine);

    const safeTitle = (title || 'document').replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'document';
    pdf.save(safeTitle + '.pdf');
    showToast('PDF exported');
  };

  const importGithub = async () => {
    if (!githubUrl.trim()) { showToast('Paste a GitHub repo URL'); return; }
    setGithubBusy(true);
    try {
      const res = await fetch('http://localhost:8080/api/github/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ repoUrl: githubUrl.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('Import failed (' + res.status + ')'));
      showToast('Imported ' + data.imported + ' files from ' + data.projectName);
      setGithubUrl('');
      setShowGithub(false);
      await loadProjects();
      await loadDocList();
      setExpandedProject(data.projectId);
    } catch (err) {
      showToast(err.message);
    } finally {
      setGithubBusy(false);
    }
  };

  const pushGithub = async () => {
    const projectId = doc?.projectId;
    if (!projectId) { showToast('Open a file from a GitHub-imported project first'); return; }
    setGithubBusy(true);
    try {
      const res = await fetch('http://localhost:8080/api/github/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ projectId, message: commitMessage, token: githubToken || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('Push failed (' + res.status + ')'));
      setGithubToken('');
      showToast('Pushed ' + data.pushed + ' files. Commit ' + data.commit.slice(0, 7));
    } catch (err) {
      showToast(err.message);
    } finally {
      setGithubBusy(false);
    }
  };

  const buildPreview = async () => {
    let html = '';
    let css = '';
    let js = '';
    const projectFiles = doc?.projectId
      ? docList.filter(d => d.projectId === doc.projectId)
      : [];
    if (projectFiles.length > 0) {
      for (const file of projectFiles) {
        const path = (file.filePath || file.title || '').toLowerCase();
        if (!/\.(html|css|js)$/.test(path)) continue;
        let fileContent = file.id === doc.id ? content : null;
        if (fileContent === null) {
          try {
            const res = await fetch('http://localhost:8080/api/docs/' + file.id, {
              headers: authHeaders()
            });
            if (res.ok) fileContent = (await res.json()).content || '';
          } catch { fileContent = ''; }
        }
        if (path.endsWith('.html')) html = fileContent || '';
        else if (path.endsWith('.css')) css += '\n' + (fileContent || '');
        else if (path.endsWith('.js')) js += '\n' + (fileContent || '');
      }
    }
    if (!html && (language === 'html' || (doc?.filePath || '').endsWith('.html'))) {
      html = content;
    }
    if (!html) {
      html = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>'
        + '<p style="font-family:sans-serif;padding:20px">No HTML file found. '
        + 'Open an .html file or a project containing index.html.</p></body></html>';
    }
    if (css && !html.includes('<style')) {
      html = html.replace('</head>', '<style>' + css + '</style></head>');
    } else if (css) {
      html = html.replace('</head>', '<style>' + css + '</style></head>');
    }
    if (js) {
      html = html.replace('</body>', '<script>' + js.replace(/<\/script>/g, '<\\/script>') + '</' + 'script></body>');
    }
    setPreviewHtml(html);
  };

  useEffect(() => {
    if (!showPreview) return;
    const timer = setTimeout(buildPreview, 500);
    return () => clearTimeout(timer);
  }, [showPreview, content, doc?.id]);

  const deploySite = async () => {
    if (!previewHtml) { showToast('Open Preview first'); return; }
    try {
      const project = projects.find(pr => pr.id === doc?.projectId);
      const res = await fetch('http://localhost:8080/api/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          projectId: doc?.projectId || null,
          name: project?.name || title || 'site',
          html: previewHtml
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('Deploy failed (' + res.status + ')'));
      try { await navigator.clipboard.writeText(data.url); } catch {}
      showToast('Deployed: ' + data.url + ' (copied)');
      window.open(data.url, '_blank');
    } catch (err) {
      showToast(err.message);
    }
  };

  const importFiles = async (fileList, isFolder) => {
    const all = Array.from(fileList || []);
    if (all.length === 0) return;
    const skipDirs = ['node_modules/', '.git/', 'target/', 'dist/', 'build/', '.idea/', '__pycache__/'];
    const textExts = ['java','py','js','ts','jsx','tsx','c','h','cpp','cs','go','rs','php','html','css','sql','json','md','txt','xml','yml','yaml','properties','gradle','sh','bat','csv','env','gitignore','dockerfile','pdf','text','log','ini','cfg','conf','toml','rst','tex','vue','svelte','scss','swift','kt','rb','lua','dart','ps1','png','jpg','jpeg','webp'];
    const files = all.filter((f) => {
      const path = f.webkitRelativePath || f.name;
      if (skipDirs.some((d) => path.includes(d))) return false;
      if (f.size > (/\.(pdf|png|jpe?g|webp)$/i.test(f.name) ? 20 * 1024 * 1024 : 1024 * 1024)) return false;
      const ext = f.name.split('.').pop().toLowerCase();
      return textExts.includes(ext) || !f.name.includes('.');
    }).slice(0, 200);

    if (files.length === 0) {
      const first = all[0];
      showToast('Nothing importable. First file: ' + (first ? first.name + ' (' + Math.round(first.size / 1024) + ' KB)' : 'none'));
      return;
    }

    const firstPath = files[0].webkitRelativePath || '';
    const projectName = isFolder && firstPath.includes('/')
      ? firstPath.split('/')[0]
      : 'Imported ' + new Date().toLocaleDateString();

    try {
      showToast('Importing ' + files.length + ' file(s)...');
      const projRes = await fetch('http://localhost:8080/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ name: projectName })
      });
      if (!projRes.ok) throw new Error('Could not create import project');
      const project = await projRes.json();

      let imported = 0;
      for (const file of files) {
        let path = file.webkitRelativePath || file.name;
        if (isFolder && path.includes('/')) path = path.split('/').slice(1).join('/');
        if (!path) continue;
        const isPdf = path.toLowerCase().endsWith('.pdf');
        const isImage = /\.(png|jpe?g|webp)$/i.test(path);
        const content = isPdf ? await extractPdfText(file) : isImage ? '# ' + file.name + '\n\nImage document — use the image editor above.' : await file.text();
        const res = await fetch('http://localhost:8080/api/docs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({
            title: path.split('/').pop(),
            content,
            projectId: project.id,
            filePath: path,
            language: isPdf ? 'markdown' : languageForPath(path)
          })
        });
        if (res.ok) {
          imported++;
          if (isPdf || isImage) {
            const created = await res.clone().json().catch(() => null);
            if (created?.id) {
              const form = new FormData();
              form.append('file', file);
              await fetch('http://localhost:8080/api/docs/' + created.id + '/file', {
                method: 'POST',
                headers: authHeaders(),
                body: form
              }).catch(() => {});
            }
          }
        }
      }
      setExpandedProject(project.id);
      refreshList();
      loadProjects();
      showToast('Imported ' + imported + ' file(s) into "' + projectName + '"');
    } catch (err) {
      showToast('Import failed: ' + err.message);
    }
  };

  const isPdfDoc = !!doc && ((doc.filePath || '').toLowerCase().endsWith('.pdf') ||
    (doc.title || '').toLowerCase().endsWith('.pdf'));
  const isImageDoc = !!doc && (/\.(png|jpe?g|webp)$/i.test(doc.filePath || '') ||
    /\.(png|jpe?g|webp)$/i.test(doc.title || ''));

  useEffect(() => {
    if (!isImageDoc || !doc?.id) { setImageUrl(''); return; }
    let url = '';
    (async () => {
      const res = await fetch('http://localhost:8080/api/docs/' + doc.id + '/file', {
        headers: authHeaders()
      });
      if (!res.ok) return;
      const blob = await res.blob();
      url = URL.createObjectURL(blob);
      setImageUrl(url);
    })();
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [doc?.id]);

  const maskPoint = (e) => {
    const canvas = maskCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * canvas.width,
      y: (e.clientY - rect.top) / rect.height * canvas.height
    };
  };

  const paintMask = (e) => {
    if (!drawingRef.current) return;
    const canvas = maskCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const point = maskPoint(e);
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    ctx.fillStyle = 'rgb(124,108,255)';
    ctx.beginPath();
    ctx.arc(point.x, point.y, brushSize * scale / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const snapshotMask = () => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d').drawImage(canvas, 0, 0);
    maskHistoryRef.current.push(copy);
    if (maskHistoryRef.current.length > 30) maskHistoryRef.current.shift();
  };

  const undoMask = () => {
    const canvas = maskCanvasRef.current;
    const previous = maskHistoryRef.current.pop();
    if (!canvas || !previous) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(previous, 0, 0);
  };

  const clearMask = () => {
    const canvas = maskCanvasRef.current;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  };

  const applyImageEdit = async () => {
    const img = imageRef.current;
    const mask = maskCanvasRef.current;
    if (!img || !mask) return;
    if (!imageEditPrompt.trim()) { showToast('Type what the brushed area should become'); return; }
    const mctx = mask.getContext('2d');
    const maskData = mctx.getImageData(0, 0, mask.width, mask.height).data;
    let minX = mask.width, minY = mask.height, maxX = 0, maxY = 0, found = false;
    for (let y = 0; y < mask.height; y += 2) {
      for (let x = 0; x < mask.width; x += 2) {
        if (maskData[(y * mask.width + x) * 4 + 3] > 0) {
          found = true;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) { showToast('Brush over the part you want to change first'); return; }
    const pad = 60;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(mask.width, maxX + pad); maxY = Math.min(mask.height, maxY + pad);
    const cropW = maxX - minX;
    const cropH = maxY - minY;

    const cropCanvas = document.createElement('canvas');
    const scaleDown = Math.min(1, 500 / Math.max(cropW, cropH));
    cropCanvas.width = Math.round(cropW * scaleDown);
    cropCanvas.height = Math.round(cropH * scaleDown);
    cropCanvas.getContext('2d').drawImage(img, minX, minY, cropW, cropH, 0, 0, cropCanvas.width, cropCanvas.height);
    const cropBase64 = cropCanvas.toDataURL('image/png').split(',')[1];

    setImageBusy(true);
    try {
      const res = await fetch('http://localhost:8080/api/image/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          imageBase64: cropBase64,
          mimeType: 'image/png',
          prompt: 'Edit this photo of handwritten notebook notes. Instruction: ' + imageEditPrompt.trim()
            + '. Apply the change ONLY to the brushed/highlighted area. Write in the exact same handwriting style, same blue ink, same size and slant as surrounding text. Keep paper lines, lighting, shadows and photo grain identical. Do not add, remove or rewrite any other text. Result must look like the original unedited photo.',
          width: Math.min(1024, Math.max(256, Math.round(cropW / 16) * 16)),
          height: Math.min(1024, Math.max(256, Math.round(cropH / 16) * 16))
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('Edit failed (' + res.status + ')'));

      const editedImg = new Image();
      await new Promise((resolve, reject) => {
        editedImg.onload = resolve;
        editedImg.onerror = reject;
        editedImg.src = 'data:' + (data.mimeType || 'image/png') + ';base64,' + data.imageBase64;
      });

      const out = document.createElement('canvas');
      out.width = img.naturalWidth;
      out.height = img.naturalHeight;
      const octx = out.getContext('2d');
      octx.drawImage(img, 0, 0);

      // Color-match edited patch to original paper tones
      const colorMatchPatch = (editedCanvas, originalImg, sx, sy, sw, sh) => {
        const ref = document.createElement('canvas');
        ref.width = sw; ref.height = sh;
        ref.getContext('2d').drawImage(originalImg, sx, sy, sw, sh, 0, 0, sw, sh);
        const stats = (canvas) => {
          const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          const mean = [0, 0, 0]; const sq = [0, 0, 0]; let n = 0;
          const border = Math.max(4, Math.round(Math.min(canvas.width, canvas.height) * 0.08));
          for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              if (x > border && x < canvas.width - border && y > border && y < canvas.height - border) continue;
              const i = (y * canvas.width + x) * 4;
              for (let c = 0; c < 3; c++) { mean[c] += data[i + c]; sq[c] += data[i + c] * data[i + c]; }
              n++;
            }
          }
          return mean.map((m, c) => {
            const mu = m / n;
            return { mean: mu, std: Math.sqrt(Math.max(1, sq[c] / n - mu * mu)) };
          });
        };
        const refStats = stats(ref);
        const editStats = stats(editedCanvas);
        const ectx = editedCanvas.getContext('2d');
        const imgData = ectx.getImageData(0, 0, editedCanvas.width, editedCanvas.height);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          for (let c = 0; c < 3; c++) {
            const ratio = refStats[c].std / editStats[c].std;
            const clamped = Math.max(0.7, Math.min(1.4, ratio));
            data[i + c] = Math.max(0, Math.min(255,
              (data[i + c] - editStats[c].mean) * clamped + refStats[c].mean));
          }
        }
        ectx.putImageData(imgData, 0, 0);
      };

      const patch = document.createElement('canvas');
      patch.width = cropW;
      patch.height = cropH;
      const pctx = patch.getContext('2d');
      pctx.drawImage(editedImg, 0, 0, cropW, cropH);
      colorMatchPatch(patch, img, minX, minY, cropW, cropH);
      pctx.globalCompositeOperation = 'destination-in';
      pctx.filter = 'blur(10px)';
      pctx.drawImage(mask, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
      pctx.filter = 'none';
      octx.drawImage(patch, minX, minY);

      const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
      const form = new FormData();
      form.append('file', blob, (title || 'image') + '.png');
      await fetch('http://localhost:8080/api/docs/' + doc.id + '/file', {
        method: 'POST', headers: authHeaders(), body: form
      });
      setImageUrl(URL.createObjectURL(blob));
      clearMask();
      showToast('Image edited and saved');
    } catch (err) {
      showToast(err.message);
    } finally {
      setImageBusy(false);
    }
  };

  useEffect(() => {
    if (!isImageDoc) return;
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoMask();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isImageDoc]);

  const downloadImage = () => {
    if (!imageUrl) return;
    const a = document.createElement('a');
    a.href = imageUrl;
    a.download = (title || 'image').replace(/\.(png|jpe?g|webp)$/i, '') + '-edited.png';
    a.click();
  };

  useEffect(() => {
    if (isPdfDoc) setPdfView('split');
    else setPdfView('editor');
  }, [doc?.id]);

  useEffect(() => {
    if (!isPdfDoc || pdfView === 'editor' || !doc?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('http://localhost:8080/api/docs/' + doc.id + '/file', {
          headers: authHeaders()
        });
        if (!res.ok) {
          setPdfPageCount(0);
          pdfDocRef.current = null;
          return;
        }
        const buffer = await res.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) return;
        pdfDocRef.current = pdf;
        setPdfPageCount(pdf.numPages);
      } catch (err) {
        console.log('PDF load failed', err.message);
      }
    })();
    return () => { cancelled = true; };
  }, [doc?.id, pdfView]);

  useEffect(() => {
    if (!pdfDocRef.current || pdfPageCount === 0) return;
    let cancelled = false;
    (async () => {
      for (let pageNum = 1; pageNum <= pdfPageCount; pageNum++) {
        const canvas = pdfCanvasRefs.current[pageNum - 1];
        if (!canvas) continue;
        const page = await pdfDocRef.current.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.6 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        if (cancelled) return;
      }
    })();
    return () => { cancelled = true; };
  }, [pdfPageCount, pdfView]);

  useEffect(() => {
    if (!doc?.id) return;
    try {
      const saved = localStorage.getItem('livedoc-overlays-' + doc.id);
      setOverlays(saved ? JSON.parse(saved) : []);
    } catch {
      setOverlays([]);
    }
  }, [doc?.id]);

  useEffect(() => {
    if (doc?.id) {
      localStorage.setItem('livedoc-overlays-' + doc.id, JSON.stringify(overlays));
    }
  }, [overlays]);

  const addOverlay = (e, pageIndex) => {
    if (!overlayMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setOverlays(prev => [...prev, {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      page: pageIndex, x, y, text: '', size: overlaySize
    }]);
  };

  const updateOverlay = (id, text) => {
    setOverlays(prev => prev.map(o => o.id === id ? { ...o, text } : o));
  };

  const deleteOverlay = (id) => {
    setOverlays(prev => prev.filter(o => o.id !== id));
  };

  const exportStampedPdf = async () => {
    try {
      const res = await fetch('http://localhost:8080/api/docs/' + doc.id + '/file', {
        headers: authHeaders()
      });
      if (!res.ok) throw new Error('Original PDF not stored. Re-import it first.');
      const buffer = await res.arrayBuffer();
      const pdfDoc = await PDFDocument.load(buffer);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      for (const overlay of overlays) {
        if (!overlay.text.trim()) continue;
        const page = pages[overlay.page];
        if (!page) continue;
        const { width, height } = page.getSize();
        const x = overlay.x * width;
        const y = height - overlay.y * height - overlay.size;
        page.drawRectangle({
          x: x - 2, y: y - 2,
          width: font.widthOfTextAtSize(overlay.text, overlay.size) + 4,
          height: overlay.size + 5,
          color: rgb(1, 1, 1)
        });
        page.drawText(overlay.text, {
          x, y, size: overlay.size, font, color: rgb(0, 0, 0)
        });
      }
      const bytes = await pdfDoc.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (title || 'document').replace(/\.pdf$/i, '') + '-edited.pdf';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Edited PDF exported — original format preserved');
    } catch (err) {
      showToast(err.message);
    }
  };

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
    <div className="auth-page">
      <div className="auth-glow"></div>
      <div className="auth-card">
        <div className="auth-logo">
          <span className="auth-logo-mark">&lt;/&gt;</span>
          <span className="logo">Live<span>Doc</span></span>
        </div>
        <p className="auth-tagline">Code together, in real time — with an AI pair programmer.</p>

        <div className="auth-tabs">
          <button
            className={'auth-tab' + (authMode === 'login' ? ' active' : '')}
            onClick={() => setAuthMode('login')}
          >Log in</button>
          <button
            className={'auth-tab' + (authMode === 'register' ? ' active' : '')}
            onClick={() => setAuthMode('register')}
          >Register</button>
        </div>

        <div className="auth-form">
          {authMode === 'register' && (
            <label className="auth-field">
              <span>Name</span>
              <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Your name" />
            </label>
          )}
          <label className="auth-field">
            <span>Email</span>
            <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="you@example.com" type="email" />
          </label>
          <label className="auth-field">
            <span>Password</span>
            <input
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder={authMode === 'register' ? '6+ characters' : 'Your password'}
              type="password"
              onKeyDown={(e) => { if (e.key === 'Enter') doAuth(); }}
            />
          </label>
          {authError && <p className="auth-error">{authError}</p>}
          <button className="auth-submit" onClick={doAuth}>
            {authMode === 'login' ? 'Log in to LiveDoc' : 'Create account'}
          </button>
        </div>

        <div className="auth-features">
          <span>Live cursors</span>
          <span>AI autocomplete</span>
          <span>Sandbox runner</span>
          <span>Share links</span>
        </div>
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
        <div className="import-row">
          <button className="mini-btn" onClick={() => importInputRef.current && importInputRef.current.click()}>
            Import files
          </button>
          <button className="mini-btn" onClick={() => importFolderRef.current && importFolderRef.current.click()}>
            Import folder
          </button>
          <button className="mini-btn" onClick={() => setShowGithub(!showGithub)}>
            GitHub
          </button>
          <input
            ref={importInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => { importFiles(e.target.files, false); e.target.value = ''; }}
          />
          <input
            ref={importFolderRef}
            type="file"
            webkitdirectory=""
            style={{ display: 'none' }}
            onChange={(e) => { importFiles(e.target.files, true); e.target.value = ''; }}
          />
        </div>
        {showGithub && (
          <div className="github-import">
            <input
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/owner/repo"
              onKeyDown={(e) => { if (e.key === 'Enter') importGithub(); }}
            />
            <button className="mini-btn primary" onClick={importGithub} disabled={githubBusy}>
              {githubBusy ? 'Importing...' : 'Import repo'}
            </button>
            <input
              type="password"
              value={githubToken}
              onChange={(e) => setGithubToken(e.target.value)}
              placeholder="GitHub token (for push, saved server-side)"
            />
            <input
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Commit message"
            />
            <button className="mini-btn" onClick={pushGithub} disabled={githubBusy}>
              {githubBusy ? 'Working...' : 'Commit + push current project'}
            </button>
          </div>
        )}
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
                          onDoubleClick={() => startRename(d)}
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
              onDoubleClick={() => startRename(d)}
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
            className={'btn' + (bottomTab === 'terminal' ? ' active' : '')}
            title="Toggle terminal (Ctrl+`)"
            onClick={() => toggleBottomTab('terminal')}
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
          <button className="btn" onClick={exportPdf} title="Export current document as PDF">Export PDF</button>
          <button
            className={'btn' + (showPreview ? ' active' : '')}
            onClick={() => setShowPreview(!showPreview)}
            title="Live HTML preview"
          >Preview</button>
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
            <span className="pdf-view-label" style={{ marginLeft: '14px' }}>Overlay:</span>
            <button
              className={'mini-btn' + (overlayMode ? ' primary' : '')}
              onClick={() => setOverlayMode(!overlayMode)}
              title="Click on the PDF page to place text"
            >
              {overlayMode ? 'Click page to add text' : 'Add text on PDF'}
            </button>
            <select
              className="overlay-size"
              value={overlaySize}
              onChange={(e) => setOverlaySize(parseInt(e.target.value, 10))}
              title="Text size"
            >
              {[9, 10, 11, 12, 14, 16, 20, 24].map(size => (
                <option key={size} value={size}>{size}pt</option>
              ))}
            </select>
            <button className="mini-btn primary" onClick={exportStampedPdf}>
              Export edited PDF ({overlays.filter(o => o.text.trim()).length})
            </button>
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

        {isPdfDoc && (
          <div className="pdf-view-bar">
            <span className="pdf-view-label">View:</span>
            {['editor', 'split', 'pdf'].map(mode => (
              <button
                key={mode}
                className={'mini-btn' + (pdfView === mode ? ' primary' : '')}
                onClick={() => setPdfView(mode)}
              >
                {mode === 'editor' ? 'Editable text' : mode === 'split' ? 'Split' : 'Original PDF'}
              </button>
            ))}
          </div>
        )}

        {isImageDoc && (
          <div className="pdf-view-bar image-edit-bar">
            <span className="pdf-view-label">Brush the part to change, then describe it:</span>
            <input
              className="image-prompt"
              value={imageEditPrompt}
              onChange={(e) => setImageEditPrompt(e.target.value)}
              placeholder='e.g. Replace the heading text with "Data Link Layer"'
            />
            <label className="pdf-view-label">Brush
              <input type="range" min="8" max="80" value={brushSize}
                onChange={(e) => setBrushSize(parseInt(e.target.value, 10))} />
            </label>
            <button className="mini-btn" onClick={undoMask}>Undo stroke</button>
            <button className="mini-btn" onClick={clearMask}>Clear brush</button>
            <button className="mini-btn primary" onClick={applyImageEdit} disabled={imageBusy}>
              {imageBusy ? 'Editing...' : 'Apply AI edit'}
            </button>
            <button className="mini-btn" onClick={downloadImage}>Download image</button>
          </div>
        )}

        <div className="workspace">
          <div className={'editor-wrap' + ((isPdfDoc && pdfView !== 'editor') || showPreview ? ' split' : '')}>
            <div className="editor-frame" style={{ display: (isPdfDoc && pdfView === 'pdf') || isImageDoc ? 'none' : 'block' }}>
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
            {showPreview && (
              <div className="preview-pane">
                <div className="preview-bar">
                  <span>Live preview</span>
                  <button className="mini-btn" onClick={buildPreview}>Refresh</button>
                  <button className="mini-btn primary" onClick={deploySite}>Deploy</button>
                  <button className="mini-btn" onClick={() => {
                    const win = window.open('', '_blank');
                    if (win) { win.document.write(previewHtml); win.document.close(); }
                  }}>Open in tab</button>
                </div>
                <iframe
                  title="Live preview"
                  className="preview-frame"
                  sandbox="allow-scripts allow-modals"
                  srcDoc={previewHtml}
                ></iframe>
              </div>
            )}
            {isImageDoc && imageUrl && (
              <div className="image-pane">
                <div className="image-stage">
                  <img
                    ref={imageRef}
                    src={imageUrl}
                    alt={title}
                    className="image-doc"
                    onLoad={(e) => {
                      const canvas = maskCanvasRef.current;
                      if (canvas) {
                        canvas.width = e.target.naturalWidth;
                        canvas.height = e.target.naturalHeight;
                      }
                    }}
                  />
                  <canvas
                    ref={maskCanvasRef}
                    className="mask-canvas"
                    onMouseDown={(e) => { snapshotMask(); drawingRef.current = true; paintMask(e); }}
                    onMouseMove={paintMask}
                    onMouseUp={() => { drawingRef.current = false; }}
                    onMouseLeave={() => { drawingRef.current = false; }}
                  ></canvas>
                </div>
              </div>
            )}
            {isPdfDoc && pdfView !== 'editor' && (
              <div className="pdf-pane">
                {pdfPageCount === 0 && (
                  <div className="pdf-missing">
                    Original PDF not stored for this document. Re-import it to enable the PDF view.
                  </div>
                )}
                {Array.from({ length: pdfPageCount }, (_, i) => (
                  <div
                    key={i}
                    className={'pdf-page-wrap' + (overlayMode ? ' placing' : '')}
                    onClick={(e) => addOverlay(e, i)}
                  >
                    <canvas
                      ref={(el) => { pdfCanvasRefs.current[i] = el; }}
                      className="pdf-page"
                    ></canvas>
                    {overlays.filter(o => o.page === i).map(o => (
                      <span
                        key={o.id}
                        className="overlay-box"
                        style={{ left: (o.x * 100) + '%', top: (o.y * 100) + '%' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          value={o.text}
                          autoFocus={!o.text}
                          placeholder="type here"
                          style={{ fontSize: (o.size * 1.15) + 'px' }}
                          onChange={(e) => updateOverlay(o.id, e.target.value)}
                        />
                        <button
                          className="overlay-delete"
                          title="Remove"
                          onClick={() => deleteOverlay(o.id)}
                        >✕</button>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            )}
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
              <button className="chip-btn" onClick={reviewCode} disabled={aiBusy}>
                Review code
              </button>
            </div>
            <div className={'ai-answer' + (aiAnswer ? '' : ' empty')}>
              {renderAiAnswer()}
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

      {bottomTab && (
        <div className="bottom-panel" style={{ height: bottomHeight + 'px' }}>
          <div className="bottom-resize" onMouseDown={startBottomResize} title="Drag to resize"></div>
          <div className="bottom-tabs">
            <button
              className={'bottom-tab' + (bottomTab === 'output' ? ' active' : '')}
              onClick={() => toggleBottomTab('output')}
            >
              Output
              {runOutput && runOutput.exitCode !== null && (
                <span className={runOutput.exitCode === 0 ? 'run-ok' : 'run-err'}>
                  {' '}· exit {runOutput.exitCode}
                </span>
              )}
              {runOutput && runOutput.timeMs !== null && (
                <span className="run-time"> · {runOutput.timeMs} ms</span>
              )}
            </button>
            <button
              className={'bottom-tab' + (bottomTab === 'terminal' ? ' active' : '')}
              onClick={() => toggleBottomTab('terminal')}
            >
              Terminal
            </button>
            <span className="bottom-tabs-spacer"></span>
            {bottomTab === 'output' && runOutput && (
              <button className="mini-btn" onClick={() => setRunOutput(null)}>Clear</button>
            )}
            <button className="mini-btn" onClick={() => toggleBottomTab(bottomTab)}>✕</button>
          </div>
          {bottomTab === 'output' && (
            <pre className="run-output">
              {runOutput ? runOutput.output : 'Run your code to see output here.'}
            </pre>
          )}
          {bottomTab === 'terminal' && (
            <div className="terminal-body" ref={terminalDivRef}></div>
          )}
        </div>
      )}
      </div>


      {renameTarget && (
        <div className="modal-overlay" onClick={() => setRenameTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>Rename {renameTarget.projectId ? 'file' : 'document'}</h3>
            <input
              className="modal-input"
              value={renameInput}
              autoFocus
              onChange={(e) => setRenameInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitRename(); }}
              placeholder={renameTarget.projectId ? 'src/Main.java' : 'Document name'}
            />
            <div className="modal-actions">
              <button className="btn" onClick={() => setRenameTarget(null)}>Cancel</button>
              <button className="btn primary" onClick={submitRename}>Rename</button>
            </div>
          </div>
        </div>
      )}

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