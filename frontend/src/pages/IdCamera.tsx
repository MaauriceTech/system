import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

/**
 * Full-screen camera for the ID photos. It opens the real camera in the page (getUserMedia),
 * so "Take photo" never falls back to a file picker on a laptop. After a shot the runner
 * chooses "Use photo" or "Retake photo".
 * If the camera can't open (blocked, none found, old browser), it says why and offers an upload.
 */

export type CameraFacing = 'environment' | 'user';
type Failure = 'denied' | 'nocam' | 'busy' | 'insecure' | 'other';

/** True when this browser can open a camera inside the page. */
export function canUseLiveCamera(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

const FAIL_COPY: Record<Failure, { title: string; text: string }> = {
  denied: {
    title: 'Camera is blocked',
    text: 'Allow camera access for this site (tap the camera or lock icon next to the address), then try again.',
  },
  nocam: { title: 'No camera found', text: "We couldn't find a camera on this device. Upload a photo instead." },
  busy: { title: 'Camera is busy', text: 'Another app is using the camera. Close it and try again.' },
  insecure: { title: "Camera can't open here", text: 'The camera only works on a secure (https) page. Upload a photo instead.' },
  other: { title: "Camera didn't open", text: 'Try again, or upload a photo instead.' },
};

function failureOf(err: unknown): Failure {
  const name = (err as { name?: string })?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return typeof window !== 'undefined' && window.isSecureContext === false ? 'insecure' : 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'nocam';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  return 'other';
}

export const IdCamera: React.FC<{
  title: string;
  hint: string;
  facing: CameraFacing;
  /** 'card' draws an ID-card frame; 'selfie' a face outline with a card below it. */
  guide: 'card' | 'selfie';
  onUse: (photo: Blob) => void;
  onCancel: () => void;
  onUpload: () => void;
}> = ({ title, hint, facing: initialFacing, guide, onUse, onCancel, onUpload }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const shotUrlRef = useRef<string | null>(null);
  const [facing, setFacing] = useState<CameraFacing>(initialFacing);
  const [starting, setStarting] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [canSwitch, setCanSwitch] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // Open (or re-open) the camera while no photo is showing.
  useEffect(() => {
    if (shot) return;
    let alive = true;
    setStarting(true);
    setFailure(null);
    if (!canUseLiveCamera()) {
      setFailure(typeof window !== 'undefined' && window.isSecureContext === false ? 'insecure' : 'other');
      setStarting(false);
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      .then(async (stream) => {
        if (!alive) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stop();
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => undefined);
        }
        setStarting(false);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
        if (alive) setCanSwitch(devices.filter((d) => d.kind === 'videoinput').length > 1);
      })
      .catch((err) => {
        if (!alive) return;
        setFailure(failureOf(err));
        setStarting(false);
      });
    return () => {
      alive = false;
    };
  }, [facing, shot, attempt, stop]);

  // Stop the camera and free the preview when the sheet closes.
  useEffect(
    () => () => {
      stop();
      if (shotUrlRef.current) URL.revokeObjectURL(shotUrlRef.current);
    },
    [stop],
  );

  // Lock page scroll, focus the sheet, Esc closes.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onCancel]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // The selfie preview is mirrored like a mirror; the saved photo is not, so the ID reads normally.
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (shotUrlRef.current) URL.revokeObjectURL(shotUrlRef.current);
        const url = URL.createObjectURL(blob);
        shotUrlRef.current = url;
        stop();
        setShot({ blob, url });
      },
      'image/jpeg',
      0.92,
    );
  };

  const retake = () => {
    if (shotUrlRef.current) URL.revokeObjectURL(shotUrlRef.current);
    shotUrlRef.current = null;
    setShot(null);
  };

  const use = () => {
    if (!shot) return;
    stop();
    onUse(shot.blob);
  };

  const mirrored = facing === 'user';

  return (
    <div className="vcam" role="dialog" aria-modal="true" aria-label={title}>
      <header className="vcam-top">
        <button type="button" className="vcam-icon" onClick={onCancel} aria-label="Close camera" ref={closeRef}>
          <X size={22} strokeWidth={2} aria-hidden />
        </button>
        <div className="vcam-title">
          <b>{title}</b>
          <span>{shot ? 'Is everything sharp and easy to read?' : hint}</span>
        </div>
        {canSwitch && !shot && !failure ? (
          <button
            type="button"
            className="vcam-icon"
            onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
            aria-label="Switch camera"
          >
            <RefreshCw size={20} strokeWidth={2} aria-hidden />
          </button>
        ) : (
          <span className="vcam-icon-gap" aria-hidden="true" />
        )}
      </header>

      <div className="vcam-stage">
        {failure ? (
          <div className="vcam-fail" role="alert">
            <b>{FAIL_COPY[failure].title}</b>
            <p>{FAIL_COPY[failure].text}</p>
            <div className="vcam-fail-btns">
              {failure !== 'nocam' && failure !== 'insecure' && (
                <button type="button" className="vcam-btn" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              )}
              <button type="button" className="vcam-btn vcam-btn-main" onClick={onUpload}>
                Upload a photo instead
              </button>
            </div>
          </div>
        ) : shot ? (
          <img className="vcam-shot" src={shot.url} alt={`${title} (your photo)`} />
        ) : (
          <>
            <video
              ref={videoRef}
              className={mirrored ? 'vcam-video vcam-mirror' : 'vcam-video'}
              playsInline
              muted
              autoPlay
              aria-label="Camera preview"
            />
            <div className={`vcam-guide vcam-guide-${guide}`} aria-hidden="true">
              {guide === 'selfie' ? (
                <>
                  <i className="vcam-face" />
                  <i className="vcam-card vcam-card-sm" />
                </>
              ) : (
                <i className="vcam-card" />
              )}
            </div>
            {starting && <p className="vcam-starting">Opening camera…</p>}
          </>
        )}
      </div>

      <footer className="vcam-bar">
        {shot ? (
          <>
            <button type="button" className="vcam-btn" onClick={retake}>
              Retake photo
            </button>
            <button type="button" className="vcam-btn vcam-btn-main" onClick={use}>
              Use photo
            </button>
          </>
        ) : failure ? null : (
          <button
            type="button"
            className="vcam-shutter"
            onClick={capture}
            disabled={starting}
            aria-label="Take photo"
          >
            <i aria-hidden="true" />
          </button>
        )}
      </footer>
    </div>
  );
};
