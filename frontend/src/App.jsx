import { useState, useEffect } from 'react';
import Editor from '@monaco-editor/react';

function App() {
  const [doc, setDoc] = useState(null);
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('http://localhost:8080/api/docs/welcome')
      .then(res => res.json())
      .then(data => {
        setDoc(data);
        setContent(data.content);
      })
      .catch(err => console.error("Error fetching doc:", err));
  }, []);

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
      body: JSON.stringify({ ...doc, content })
    });
    const data = await res.json();
    setDoc(data);
    setSaving(false);
  };

  if (!doc) return <div style={{ padding: '20px', color: 'white', background: '#1e1e1e', height: '100vh' }}>Loading from database...</div>;

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif', background: '#1e1e1e', color: 'white', minHeight: '100vh' }}>
<h1>{doc.title || 'Untitled'} (v{doc.version || 0})</h1>
      <div style={{ height: '60vh', border: '1px solid #444', marginBottom: '10px' }}>
        <Editor
          height="100%"
          defaultLanguage="java"
          value={content}
          onChange={(value) => setContent(value || '')}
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