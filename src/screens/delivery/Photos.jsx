import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../state.jsx';
import { Icon } from '../../ui/kit.jsx';
import { uid } from '../../lib/util.js';

// Shrink to ≤1000px JPEG (~80–150 KB) so photos can sync to other devices.
function compress(src, max = 1000, q = 0.72) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', q)); };
    img.onerror = () => res(src); img.src = src;
  });
}

export function PhotoCapture({ attachments, setAttachments }) {
  const fileRef = useRef(null);
  const add = async files => {
    for (const f of Array.from(files)) {
      const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      const isVideo = f.type.startsWith('video');
      setAttachments(a => [...a, { id: uid(), type: isVideo ? 'video' : 'photo', timestamp: new Date().toISOString(), data: null, _pending: true }]);
      const final = isVideo ? data : await compress(data);
      setAttachments(a => { const i = a.findIndex(x => x._pending); if (i < 0) return a; const n = [...a]; n[i] = { ...n[i], data: final, _pending: undefined }; return n; });
    }
  };
  return <div style={{ marginTop: 14 }}>
    <div className="row wrap">
      <span className="label" style={{ margin: 0 }}><Icon name="camera" size={13} /> Photos</span>
      <button type="button" className="btn btn-sm btn-secondary" onClick={() => fileRef.current?.click()}><Icon name="camera" size={14} />Take / add photo</button>
      <span className="tiny muted">Photos sync to every device; videos stay on this one.</span>
      <input ref={fileRef} type="file" accept="image/*,video/*" capture="environment" multiple hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
    </div>
    {attachments.length > 0 && <div className="photo-grid">{attachments.map(a => <div key={a.id} className="photo-thumb">
      {!a.data ? <span className="tiny muted">processing…</span> : a.type === 'photo' ? <img src={a.data} alt="" /> : <video src={a.data} controls />}
      <button type="button" className="photo-remove" onClick={() => setAttachments(x => x.filter(y => y.id !== a.id))} aria-label="Remove photo">✕</button>
    </div>)}</div>}
  </div>;
}

// Shows a stored attachment, fetching its image from the server when this device
// doesn't have it (e.g. a photo taken on the driver's phone, viewed in the office).
export function AttachmentThumb({ att, size }) {
  const { loadAttachment } = useApp();
  const [src, setSrc] = useState(att.data || null);
  const [state, setState] = useState(att.data ? 'ok' : 'idle');
  useEffect(() => {
    if (src || att.type !== 'photo' || !att.id) return;
    let live = true; setState('loading');
    loadAttachment(att.id).then(d => { if (!live) return; if (d) { setSrc(d); setState('ok'); } else setState('missing'); });
    return () => { live = false; };
  }, [att.id]);
  const style = size ? { width: size, height: size * .75 } : undefined;
  if (src) return att.type === 'video' ? <video src={src} controls style={{ maxWidth: '100%', ...style }} /> : <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="Delivery photo" style={{ maxWidth: 220, borderRadius: 6, display: 'block', ...style }} /></a>;
  return <div className="photo-thumb" style={{ width: 120, ...style }}><span className="tiny muted center">{state === 'loading' ? 'loading…' : att.type === 'video' ? 'video on another device' : 'photo on another device'}</span></div>;
}
