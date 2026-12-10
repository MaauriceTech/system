import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Camera, Check, ChevronLeft, Lock, Upload, UserRound } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import { usePublicTheme } from '../components/public/publicTheme';
import { STRINGS } from '../data/strings';
import { idNumberError, normalizeIdNumber } from '../services/api';
import { mockApi } from '../services/mockApi';
import type { IdDocType } from '../types';
import { ID_PHOTO_ACCEPT, IdPhotoError, prepareIdPhoto } from '../utils/idPhoto';
import { IdCamera, canUseLiveCamera } from './IdCamera';
import './verifyId.css';

type PhotoKey = 'front' | 'back' | 'selfie';
type Step = 'details' | PhotoKey | 'review';
/** How the photo was added: decides "Retake photo" vs "Re-upload". */
type PhotoSource = 'camera' | 'upload';
type Photo = { blob: Blob; url: string; source: PhotoSource };

const photoKeysFor = (t: IdDocType): PhotoKey[] => (t === 'passport' ? ['front', 'selfie'] : ['front', 'back', 'selfie']);
const stepsFor = (t: IdDocType): Step[] => ['details', ...photoKeysFor(t), 'review'];

/** [label on wider screens, short label on phones] */
function labelsFor(step: Step, t: IdDocType): [string, string] {
  switch (step) {
    case 'details':
      return ['Details', 'Details'];
    case 'front':
      return t === 'passport' ? ['Photo page', 'Photo'] : ['Front of ID', 'Front'];
    case 'back':
      return ['Back of ID', 'Back'];
    case 'selfie':
      return ['Selfie', 'Selfie'];
    default:
      return ['Submit', 'Submit'];
  }
}

const PHOTO_COPY: Record<PhotoKey, { title: (t: IdDocType) => string; sub: string; capture: 'environment' | 'user' }> = {
  front: {
    title: (t) => (t === 'passport' ? 'Photo page of your passport' : 'Front of your ID'),
    sub: 'Fit the whole card in the frame.',
    capture: 'environment',
  },
  back: { title: () => 'Back of your ID', sub: 'Turn it over and take one more.', capture: 'environment' },
  selfie: { title: () => 'A selfie holding your ID', sub: 'Your face and the ID, both clear.', capture: 'user' },
};

const thumbLabel = (k: PhotoKey, t: IdDocType) => labelsFor(k, t)[1];
const redoLabel = (p: Photo | undefined) => (p?.source === 'upload' ? 'Re-upload' : 'Retake photo');

/**
 * Standalone page where a new runner sends their ID (between sign-up and the dashboard).
 * Steps: Details -> Front -> Back (National ID only) -> Selfie -> "Ready to send?" -> Submit.
 * After Submit the runner lands on the dashboard, which shows only the waiting message.
 */
export const VerifyIdPage: React.FC = () => {
  usePublicTheme();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [idType, setIdType] = useState<IdDocType>('national_id');
  const [num, setNum] = useState('');
  const [showNumErr, setShowNumErr] = useState(false);
  const [serverNumErr, setServerNumErr] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Partial<Record<PhotoKey, Photo>>>({});
  const [step, setStep] = useState<Step>('details');
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ text: string; info?: boolean } | null>(null);
  /** The in-page camera is open for this photo. */
  const [cameraFor, setCameraFor] = useState<PhotoKey | null>(null);

  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // Free the photo previews when leaving the page.
  useEffect(
    () => () => {
      Object.values(photosRef.current).forEach((p) => p && URL.revokeObjectURL(p.url));
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Load where the check stands (and the admin's reason after a re-upload request).
  useEffect(() => {
    let alive = true;
    mockApi
      .getMyIdCheck()
      .then((mine) => {
        if (!alive) return;
        if (mine.status === 'reupload') {
          setReason(mine.reason);
          if (mine.idType) setIdType(mine.idType);
        }
      })
      .catch(() => undefined) // the form still works; Submit reports any problem
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const steps = stepsFor(idType);
  const photoKeys = photoKeysFor(idType);
  const numErr = serverNumErr || idNumberError(idType, num);
  const numOk = !numErr;

  const go = useCallback((next: Step) => {
    setToast(null);
    setStep(next);
    window.scrollTo(0, 0);
  }, []);

  const chooseType = (t: IdDocType) => {
    if (t === idType) return;
    const had = Object.keys(photos).length > 0;
    Object.values(photos).forEach((p) => p && URL.revokeObjectURL(p.url));
    setPhotos({});
    setIdType(t);
    setNum('');
    setShowNumErr(false);
    setServerNumErr(null);
    if (had) setToast({ text: 'Photos cleared to match the new ID type', info: true });
    window.setTimeout(() => document.getElementById('vid-num')?.focus(), 0);
  };

  const onNumChange = (raw: string) => {
    let v = raw.toUpperCase();
    v = idType === 'passport' ? v.replace(/[^A-Z0-9]/g, '') : v.replace(/\D/g, '');
    setNum(v);
    setServerNumErr(null);
  };

  /** The phone's own camera app (only when the in-page camera can't be used at all). */
  const openNativeCamera = (key: PhotoKey) => {
    const input = cameraRef.current;
    if (!input) return;
    input.setAttribute('capture', PHOTO_COPY[key].capture);
    input.value = '';
    input.click();
  };

  const openUpload = () => {
    const input = fileRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  /** "Take photo": the live camera in the page; old browsers get the phone's camera app. */
  const openCamera = (key: PhotoKey) => {
    if (canUseLiveCamera()) setCameraFor(key);
    else openNativeCamera(key);
  };

  const keep = async (key: PhotoKey, file: File, source: PhotoSource) => {
    setPreparing(true);
    try {
      const blob = await prepareIdPhoto(file);
      const url = URL.createObjectURL(blob);
      setPhotos((prev) => {
        const old = prev[key];
        if (old) URL.revokeObjectURL(old.url);
        return { ...prev, [key]: { blob, url, source } };
      });
    } catch (err) {
      setToast({ text: err instanceof IdPhotoError ? err.message : "We couldn't use that photo. Try another one." });
    } finally {
      setPreparing(false);
    }
  };

  const onFile = (source: PhotoSource) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The picker only opens on a photo step, so the photo belongs to the current step.
    const key = step === 'front' || step === 'back' || step === 'selfie' ? step : null;
    if (!file || !key) return;
    void keep(key, file, source);
  };

  const onCameraPhoto = (blob: Blob) => {
    const key = cameraFor;
    setCameraFor(null);
    if (key) void keep(key, new File([blob], `${key}.jpg`, { type: 'image/jpeg' }), 'camera');
  };

  const submit = async () => {
    if (submitting) return;
    if (!numOk) return go('details');
    const missing = photoKeys.find((k) => !photos[k]);
    if (missing) return go(missing);
    setSubmitting(true);
    try {
      await mockApi.submitIdCheck({
        idType,
        idNumber: normalizeIdNumber(num),
        front: photos.front!.blob,
        back: idType === 'national_id' ? photos.back!.blob : null,
        selfie: photos.selfie!.blob,
      });
      navigate('/provider/dashboard', { replace: true });
    } catch (err) {
      const e = err as { code?: string; message?: string; fieldErrors?: Record<string, string> };
      if (e.code === 'INVALID_TRANSITION') {
        // Already sent (another tab) or approved: refresh, the route guard moves the runner on.
        await mockApi.getMyIdCheck().catch(() => undefined);
        navigate('/provider/dashboard', { replace: true });
        return;
      }
      const fieldKeys = Object.keys(e.fieldErrors || {});
      if (e.fieldErrors?.idNumber) {
        setServerNumErr(e.fieldErrors.idNumber);
        setShowNumErr(true);
        go('details');
      } else {
        const photoKey = fieldKeys.find((k): k is PhotoKey => k === 'front' || k === 'back' || k === 'selfie');
        if (photoKey) go(photoKey);
      }
      const fieldMsg = fieldKeys.length ? e.fieldErrors![fieldKeys[0]] : null;
      setToast({ text: fieldMsg || e.message || "Couldn't send your ID. Check your connection and try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    await mockApi.logout().catch(() => undefined);
    navigate('/login', { replace: true });
  };

  const stepIndex = steps.indexOf(step);

  const progress = (
    <div className="vid-pg" aria-label={`Step ${stepIndex + 1} of ${steps.length}`}>
      <div className="vid-pg-bars" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((k, j) => (
          <i key={k} className={j <= stepIndex ? 'on' : ''} />
        ))}
      </div>
      <div className="vid-pg-labs" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((k, j) => {
          const done = j < stepIndex;
          const [long, short] = labelsFor(k, idType);
          const content = (
            <>
              {done ? '✓ ' : ''}
              <span className="l">{long}</span>
              <span className="s">{short}</span>
            </>
          );
          return done ? (
            <button key={k} type="button" className="dn" onClick={() => go(k)} aria-label={`Back to ${long}`}>
              {content}
            </button>
          ) : (
            <span key={k} className={j === stepIndex ? 'cur' : ''} aria-current={j === stepIndex ? 'step' : undefined}>
              {content}
            </span>
          );
        })}
      </div>
    </div>
  );

  const backBtn =
    stepIndex > 0 ? (
      <button type="button" className="vid-back" onClick={() => go(steps[stepIndex - 1])}>
        <ChevronLeft size={20} strokeWidth={2} aria-hidden />
        Back
      </button>
    ) : null;

  const foot = (
    <div className="vid-foot">
      <Lock size={14} strokeWidth={2} aria-hidden />
      Only our admins see this
    </div>
  );

  let screen: React.ReactNode;
  if (loading) {
    screen = <p className="vid-loading">Loading…</p>;
  } else if (step === 'details') {
    const label = idType === 'passport' ? 'Passport number' : 'ID number';
    const showErr = (showNumErr || Boolean(serverNumErr)) && num.length > 0 && !numOk;
    screen = (
      <>
        {progress}
        {reason && (
          <div className="vid-note" role="alert">
            <b>Please send your ID again</b>
            <p>{reason}</p>
          </div>
        )}
        <h1>Which ID do you have?</h1>
        <p className="vid-sub">So customers know who's coming.</p>
        <div className="vid-seg" role="group" aria-label="ID type">
          <button type="button" aria-pressed={idType === 'national_id'} onClick={() => chooseType('national_id')}>
            National ID
          </button>
          <button type="button" aria-pressed={idType === 'passport'} onClick={() => chooseType('passport')}>
            Passport
          </button>
        </div>
        <input
          id="vid-num"
          className={`vid-inp${showErr ? ' bad' : ''}`}
          inputMode={idType === 'passport' ? 'text' : 'numeric'}
          autoComplete="off"
          maxLength={idType === 'passport' ? 10 : 8}
          placeholder={label}
          aria-label={label}
          aria-invalid={showErr || undefined}
          aria-describedby="vid-num-err"
          value={num}
          onChange={(e) => onNumChange(e.target.value)}
          onBlur={() => num && setShowNumErr(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && numOk) go(steps[1]);
          }}
        />
        <div className="vid-err" id="vid-num-err" aria-live="polite">
          {showErr ? numErr : ''}
        </div>
        <div className="vid-grow" />
        <button type="button" className="vid-btn" disabled={!numOk} onClick={() => go(steps[1])}>
          Continue
        </button>
        {foot}
      </>
    );
  } else if (step === 'review') {
    screen = (
      <>
        {progress}
        {backBtn}
        <h1>Ready to send?</h1>
        <p className="vid-sub">Our team checks it, usually within 24 hours.</p>
        <div className="vid-rv">
          <div className="vid-rv-num">
            <span>{idType === 'passport' ? 'Passport' : 'National ID'}</span>
            <b>{num}</b>
            <button type="button" className="vid-edit" onClick={() => go('details')}>
              Edit
            </button>
          </div>
          <div className="vid-rv-photos">
            {photoKeys.map((k) => (
              <button
                key={k}
                type="button"
                className="vid-rv-thumb"
                onClick={() => go(k)}
                aria-label={`Change ${thumbLabel(k, idType)}`}
              >
                {photos[k] && <img src={photos[k]!.url} alt="" />}
                <small>{thumbLabel(k, idType)}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="vid-grow" />
        <button type="button" className="vid-btn" disabled={submitting} onClick={submit}>
          {submitting ? 'Sending…' : 'Submit'}
        </button>
        {foot}
      </>
    );
  } else {
    const copy = PHOTO_COPY[step];
    const photo = photos[step];
    const tall = step === 'selfie';
    screen = (
      <>
        {progress}
        {backBtn}
        <h1>{copy.title(idType)}</h1>
        <p className="vid-sub">{copy.sub}</p>
        {photo ? (
          <>
            <div className={`vid-shot got${tall ? ' tall' : ''}`}>
              <img src={photo.url} alt={copy.title(idType)} />
            </div>
            <div className="vid-ok">
              <Check size={18} strokeWidth={2.6} aria-hidden />
              {photo.source === 'camera' ? 'Photo taken' : 'Photo uploaded'}
            </div>
          </>
        ) : (
          <button
            type="button"
            className={`vid-shot${tall ? ' tall' : ''}`}
            onClick={() => openCamera(step)}
            disabled={preparing}
          >
            <span className="vid-shot-icon">
              {tall ? <UserRound size={28} strokeWidth={2} aria-hidden /> : <Camera size={28} strokeWidth={2} aria-hidden />}
            </span>
            {preparing ? 'Preparing photo…' : 'Tap to take photo'}
          </button>
        )}
        <div className="vid-grow" />
        {photo ? (
          <>
            <button type="button" className="vid-btn" disabled={preparing} onClick={() => go(steps[stepIndex + 1])}>
              Continue
            </button>
            <button
              type="button"
              className="vid-link"
              disabled={preparing}
              onClick={() => (photo.source === 'upload' ? openUpload() : openCamera(step))}
            >
              {preparing ? 'Preparing photo…' : redoLabel(photo)}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="vid-btn" disabled={preparing} onClick={() => openCamera(step)}>
              <Camera size={20} strokeWidth={2} aria-hidden />
              Take photo
            </button>
            <button type="button" className="vid-link" disabled={preparing} onClick={openUpload}>
              <Upload size={16} strokeWidth={2} aria-hidden />
              Upload a photo instead
            </button>
          </>
        )}
      </>
    );
  }

  return (
    <div className="vid-page pub-page font-sans">
      <header className="vid-top">
        <div className="vid-brand">
          <BrandLogo className="w-7 h-7" />
          {STRINGS.common.appName}
        </div>
        <button type="button" className="vid-signout" onClick={signOut}>
          Sign out
        </button>
      </header>
      <main className="vid-wrap">
        <div className="vid-screen" key={loading ? 'loading' : step}>
          {screen}
        </div>
      </main>
      {/* Phone camera app fallback: Android only opens the camera directly for accept="image/*". */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="vid-camera-input"
        onChange={onFile('camera')}
      />
      <input
        ref={fileRef}
        type="file"
        accept={ID_PHOTO_ACCEPT}
        hidden
        data-testid="vid-file-input"
        onChange={onFile('upload')}
      />
      {cameraFor && (
        <IdCamera
          title={PHOTO_COPY[cameraFor].title(idType)}
          hint={PHOTO_COPY[cameraFor].sub}
          facing={PHOTO_COPY[cameraFor].capture}
          guide={cameraFor === 'selfie' ? 'selfie' : 'card'}
          onUse={onCameraPhoto}
          onCancel={() => setCameraFor(null)}
          onUpload={() => {
            setCameraFor(null);
            openUpload();
          }}
        />
      )}
      {toast && (
        <div className={`vid-toast${toast.info ? ' info' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
};
