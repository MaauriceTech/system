import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router';
import { RoleGuard } from '../app/guards/RoleGuard';
import { GuestGuard } from '../app/guards/GuestGuard';
import { providerHomePath, pathOpenWhileIdLocked, idCheckOf } from '../app/providerAccess';
import { VerifyIdPage } from '../pages/VerifyIdPage';
import { ProviderWorkspace } from '../workspaces/ProviderWorkspace';
import { AdminWorkspace } from '../workspaces/AdminWorkspace';
import { mockApi } from '../services/mockApi';
import { idNumberError } from '../services/api';
import { useAppStore } from '../store';
import { createTestUser } from './factories';

const admin = createTestUser({ id: 'usr_idc_admin', name: 'Grace Admin', email: 'idadmin@gmail.com', role: 'admin' });

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname}</div>;
}

function guarded(path: string, el: React.ReactNode) {
  return <Route path={path} element={<RoleGuard allowedRoles={['provider']}>{el}</RoleGuard>} />;
}

function appRoutes(initial: string) {
  return (
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        {guarded('/provider/verify-id', <VerifyIdPage />)}
        {guarded('/provider/dashboard', <ProviderWorkspace />)}
        {guarded('/provider/listing', <ProviderWorkspace />)}
        {guarded('/provider/jobs', <ProviderWorkspace />)}
        {guarded('/provider/support', <ProviderWorkspace />)}
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
      <Where />
    </MemoryRouter>
  );
}

/** The Undo toast on the Verification page (the app has other status regions). */
const undoToast = () => {
  const el = document.querySelector('.vf-toast');
  if (!el) throw new Error('No Undo toast on screen');
  return el as HTMLElement;
};

const jpeg = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], name, { type: 'image/jpeg' });

async function registerRunner(email = 'newrunner@gmail.com') {
  await mockApi.register({ name: 'Kevin Mwangi', email, phone: '0712345678', password: 'Passw0rd!', role: 'provider' });
  return useAppStore.getState().currentSession!.user;
}

async function sendIdAs(runnerEmail: string) {
  await mockApi.login(runnerEmail, 'x');
  return mockApi.submitIdCheck({
    idType: 'national_id',
    idNumber: '32145678',
    front: jpeg('f.jpg'),
    back: jpeg('b.jpg'),
    selfie: jpeg('s.jpg'),
  });
}

describe('Runner ID check', () => {
  beforeAll(() => {
    // jsdom has no object URLs; browsers do.
    let n = 0;
    URL.createObjectURL = () => `blob:test/${++n}`;
    URL.revokeObjectURL = () => undefined;
  });

  beforeEach(() => {
    localStorage.clear();
    useAppStore.getState().clearState();
    useAppStore.setState({ users: [admin] });
    document.documentElement.removeAttribute('data-nec-workspace');
  });

  it('routing rules: none -> upload page, pending -> waiting dashboard, approved -> listing first', () => {
    expect(providerHomePath('none', false)).toBe('/provider/verify-id');
    expect(providerHomePath('reupload', false)).toBe('/provider/verify-id');
    expect(providerHomePath('pending', false)).toBe('/provider/dashboard');
    expect(providerHomePath('approved', false)).toBe('/provider/listing');
    expect(providerHomePath('approved', true)).toBe('/provider/dashboard');

    expect(pathOpenWhileIdLocked('none', '/provider/dashboard')).toBe(false);
    expect(pathOpenWhileIdLocked('pending', '/provider/verify-id')).toBe(false);
    expect(pathOpenWhileIdLocked('pending', '/provider/support/abc')).toBe(true);
    expect(pathOpenWhileIdLocked('pending', '/provider/listing')).toBe(false);
    expect(pathOpenWhileIdLocked('reupload', '/provider/verify-id')).toBe(true);

    // Sessions saved before ID checks existed have no idCheck: treated as approved.
    expect(idCheckOf({ role: 'provider' })).toBe('approved');
    expect(idCheckOf({ role: 'customer', idCheck: 'none' })).toBe('approved');

    expect(idNumberError('national_id', '3214 5678')).toBeNull();
    expect(idNumberError('national_id', '12345')).toMatch(/7 or 8 digits/);
    expect(idNumberError('passport', 'ak1234567')).toBeNull();
    expect(idNumberError('passport', '1234567')).toMatch(/AK1234567/);
  });

  it('a brand-new runner can only open the upload page, and cannot save a listing', async () => {
    const runner = await registerRunner();
    expect(runner.idCheck).toBe('none');
    await expect(
      mockApi.saveListing({ serviceType: 'Shopping', area: 'Nyeri CBD', price: 300 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    render(appRoutes('/provider/jobs'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/verify-id'));
    expect(await screen.findByRole('heading', { name: 'Which ID do you have?' })).toBeInTheDocument();
  });

  it('GuestGuard sends a signed-in new runner to the upload page', async () => {
    await registerRunner();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route
            path="/login"
            element={
              <GuestGuard>
                <div>Login page</div>
              </GuestGuard>
            }
          />
          <Route path="/provider/verify-id" element={<div>Upload page</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Upload page')).toBeInTheDocument();
  });

  it('steps through Details, Front, Back, Selfie, "Ready to send?" and lands on the locked dashboard', async () => {
    await registerRunner();
    render(appRoutes('/provider/verify-id'));

    await screen.findByRole('heading', { name: 'Which ID do you have?' });
    // Progress bar labels, Submit last.
    expect(screen.getAllByText('Details').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Front of ID').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Submit').length).toBeGreaterThan(0);

    const num = screen.getByLabelText('ID number');
    const cont = screen.getByRole('button', { name: 'Continue' });
    expect(cont).toBeDisabled();
    fireEvent.change(num, { target: { value: '12a3' } });
    expect(num).toHaveValue('123'); // letters are dropped for a National ID
    fireEvent.blur(num);
    expect(screen.getByText('Should be 7 or 8 digits')).toBeInTheDocument();
    fireEvent.change(num, { target: { value: '32145678' } });
    expect(cont).toBeEnabled();
    fireEvent.click(cont);

    // Front
    await screen.findByRole('heading', { name: 'Front of your ID' });
    expect(screen.getByRole('button', { name: /Upload a photo instead/ })).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vid-file-input'), { target: { files: [jpeg('front.jpg')] } });
    await screen.findByText('Photo uploaded');
    // An uploaded photo is replaced by uploading again.
    expect(screen.getByRole('button', { name: 'Re-upload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retake photo' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Back
    await screen.findByRole('heading', { name: 'Back of your ID' });
    fireEvent.change(screen.getByTestId('vid-camera-input'), { target: { files: [jpeg('back.jpg')] } });
    await screen.findByText('Photo taken');
    // A camera photo is replaced by taking another.
    expect(screen.getByRole('button', { name: 'Retake photo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Selfie: a PDF is refused
    await screen.findByRole('heading', { name: 'A selfie holding your ID' });
    fireEvent.change(screen.getByTestId('vid-file-input'), {
      target: { files: [new File(['%PDF'], 'id.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText('Use a photo (JPG, PNG or WebP).')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vid-file-input'), { target: { files: [jpeg('selfie.jpg')] } });
    await screen.findByText('Photo uploaded');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Review
    await screen.findByRole('heading', { name: 'Ready to send?' });
    expect(screen.getByText('32145678')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Front' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Back' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Selfie' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/dashboard'));
    expect(useAppStore.getState().currentSession?.user.idCheck).toBe('pending');
    expect(await screen.findByRole('heading', { name: 'Awaiting verification' })).toBeInTheDocument();
    expect(screen.getByText(/we'll let you know/i)).toBeInTheDocument();
    expect(screen.queryByText(/email you/i)).not.toBeInTheDocument();

    // Sidebar: only Overview and Support open.
    const nav = document.getElementById('side-links')!;
    expect(within(nav).getByRole('button', { name: /Overview/, hidden: true })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: /Support/, hidden: true })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: /Jobs/, hidden: true })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: /My listing/, hidden: true })).toBeDisabled();

    // Admins got a notification.
    const adminNote = useAppStore
      .getState()
      .notifications.find((n) => n.userId === admin.id && n.kind === 'id_check_submitted');
    expect(adminNote?.message).toMatch(/Kevin Mwangi sent their ID/);
  });

  it('passport skips the back photo; switching type clears photos', async () => {
    await registerRunner();
    render(appRoutes('/provider/verify-id'));
    await screen.findByRole('heading', { name: 'Which ID do you have?' });
    fireEvent.click(screen.getByRole('button', { name: 'Passport' }));
    expect(screen.queryAllByText('Back of ID')).toHaveLength(0);
    const num = screen.getByLabelText('Passport number');
    fireEvent.change(num, { target: { value: 'ak-1234567' } });
    expect(num).toHaveValue('AK1234567');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Photo page of your passport' });
    fireEvent.change(screen.getByTestId('vid-file-input'), { target: { files: [jpeg('p.jpg')] } });
    await screen.findByText('Photo uploaded');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'A selfie holding your ID' });
  });

  it('admin asks for a re-upload with a reason; the runner sees it, sends again, gets approved, then sets up a listing', async () => {
    const runner = await registerRunner('flow@gmail.com');
    await sendIdAs('flow@gmail.com');

    // Admin: the ID checks tab opens by default; the list shows no photos and only the last 4 digits.
    await mockApi.login(admin.email, 'x');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/verification']}>
        <Routes>
          <Route path="/admin/verification" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('tab', { name: /ID checks/ })).toHaveAttribute('aria-selected', 'true');
    const row = await screen.findByRole('row', { name: 'ID check for Kevin Mwangi' });
    expect(within(row).getByText('National ID')).toBeInTheDocument();
    expect(within(row).getByText('•••• 5678')).toBeInTheDocument();
    expect(within(row).queryAllByRole('img')).toHaveLength(0);

    // One runner at a time: photos load in the panel, with the full number.
    fireEvent.click(within(row).getByRole('button', { name: 'Review Kevin Mwangi' }));
    const panel = await screen.findByRole('dialog', { name: 'Review ID for Kevin Mwangi' });
    await waitFor(() => expect(within(panel).getAllByRole('img')).toHaveLength(3));
    expect(within(panel).getByText('32145678')).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', { name: 'Ask to re-upload' }));
    fireEvent.click(within(panel).getByLabelText('A photo is blurry or too dark.'));
    fireEvent.change(within(panel).getByLabelText('Add a note (optional)'), { target: { value: 'Retake the back.' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Send request' }));

    // No pop-up: the row leaves the list at once and "Undo" shows for 6 seconds.
    await waitFor(() => expect(screen.queryByRole('row', { name: 'ID check for Kevin Mwangi' })).not.toBeInTheDocument());
    expect(undoToast()).toHaveTextContent('Kevin Mwangi was asked to send their ID again.');
    expect(useAppStore.getState().idChecks?.[runner.id]?.status).toBe('pending'); // not sent yet
    await act(async () => {
      vi.advanceTimersByTime(6100);
    });
    await waitFor(() => expect(useAppStore.getState().idChecks?.[runner.id]?.status).toBe('reupload'));
    vi.useRealTimers();
    unmount();

    const reuploadNote = useAppStore
      .getState()
      .notifications.find((n) => n.userId === runner.id && n.kind === 'id_check_reupload');
    expect(reuploadNote?.message).toBe('Please send your ID again: A photo is blurry or too dark. Retake the back.');

    // Runner signs in: lands on the upload page with the reason.
    await mockApi.login('flow@gmail.com', 'x');
    expect(useAppStore.getState().currentSession?.user.idCheck).toBe('reupload');
    const r2 = render(appRoutes('/provider/listing'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/verify-id'));
    expect(await screen.findByText('Please send your ID again')).toBeInTheDocument();
    expect(screen.getByText('A photo is blurry or too dark. Retake the back.')).toBeInTheDocument();
    r2.unmount();

    await sendIdAs('flow@gmail.com');
    const list = (await (async () => {
      await mockApi.login(admin.email, 'x');
      return mockApi.listIdChecks();
    })()).items[0];
    expect(list).toMatchObject({ resubmitted: true, previousReason: expect.stringMatching(/blurry/) });
    await mockApi.reviewIdCheck(runner.id, 'approve');

    // Approved: the runner goes to My listing first and can save it.
    await mockApi.login('flow@gmail.com', 'x');
    expect(useAppStore.getState().currentSession?.user.idCheck).toBe('approved');
    render(appRoutes('/provider/dashboard'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/listing'));
    await expect(
      mockApi.saveListing({ serviceType: 'Shopping', area: 'Nyeri CBD', price: 300 }),
    ).resolves.toBeTruthy();
  }, 30000);

  it('a pending runner on the dashboard sees the reason when an admin asks for a re-upload', async () => {
    const runner = await registerRunner('dash@gmail.com');
    await sendIdAs('dash@gmail.com');
    await mockApi.login(admin.email, 'x');
    await mockApi.reviewIdCheck(runner.id, 'reupload', 'The selfie is too dark.');
    // Session still says pending (old tab); loading the dashboard refreshes it.
    useAppStore.getState().setSession({ user: { ...runner, idCheck: 'pending' }, token: 't' });
    render(appRoutes('/provider/dashboard'));
    expect(await screen.findByRole('heading', { name: 'Please send your ID again' })).toBeInTheDocument();
    expect(screen.getByText('The selfie is too dark.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send ID again' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/verify-id'));
  });

  it('a rejected runner sees the reason, only Support, and cannot open the upload page', async () => {
    const runner = await registerRunner('rej@gmail.com');
    await sendIdAs('rej@gmail.com');
    await mockApi.login(admin.email, 'x');
    await mockApi.reviewIdCheck(runner.id, 'reject', 'The ID belongs to someone else.');
    expect(providerHomePath('rejected', false)).toBe('/provider/dashboard');
    expect(pathOpenWhileIdLocked('rejected', '/provider/verify-id')).toBe(false);
    expect(pathOpenWhileIdLocked('rejected', '/provider/support')).toBe(true);

    await mockApi.login('rej@gmail.com', 'x');
    expect(useAppStore.getState().currentSession?.user.idCheck).toBe('rejected');
    await expect(
      mockApi.submitIdCheck({ idType: 'national_id', idNumber: '32145678', front: jpeg('f'), back: jpeg('b'), selfie: jpeg('s') }),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    render(appRoutes('/provider/verify-id'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/dashboard'));
    expect(await screen.findByRole('heading', { name: "We couldn't accept your ID" })).toBeInTheDocument();
    expect(screen.getByText('The ID belongs to someone else.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send ID again/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Contact support' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/provider/support'));
  });

  describe('in-page camera', () => {
    const realMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    afterEach(() => {
      if (realMedia) Object.defineProperty(navigator, 'mediaDevices', realMedia);
      else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
      vi.restoreAllMocks();
    });

    function fakeCamera(getUserMedia: () => Promise<MediaStream>) {
      const stop = vi.fn();
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: vi.fn(getUserMedia),
          enumerateDevices: vi.fn(async () => [{ kind: 'videoinput' }, { kind: 'videoinput' }]),
        },
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
      return { stop, stream: { getTracks: () => [{ stop }] } as unknown as MediaStream };
    }

    async function toFrontStep() {
      await registerRunner();
      render(appRoutes('/provider/verify-id'));
      await screen.findByRole('heading', { name: 'Which ID do you have?' });
      fireEvent.change(screen.getByLabelText('ID number'), { target: { value: '32145678' } });
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      await screen.findByRole('heading', { name: 'Front of your ID' });
    }

    it('"Take photo" opens the live camera (not a file picker); "Use photo" keeps it and offers "Retake photo"', async () => {
      const cam = fakeCamera(async () => cam.stream);
      await toFrontStep();
      const pickerClick = vi.spyOn(HTMLInputElement.prototype, 'click');
      fireEvent.click(screen.getByRole('button', { name: 'Take photo' }));
      const sheet = await screen.findByRole('dialog', { name: 'Front of your ID' });
      expect(pickerClick).not.toHaveBeenCalled();
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
        expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) }),
      );
      expect(await within(sheet).findByRole('button', { name: 'Switch camera' })).toBeInTheDocument();

      // Take the shot (jsdom has no real video or canvas: stand in for them just for the capture).
      vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
      vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
      const getContext = vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
      const toBlob = vi
        .spyOn(HTMLCanvasElement.prototype, 'toBlob')
        .mockImplementation((cb) => cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })));
      await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Take photo' })).toBeEnabled());
      fireEvent.click(within(sheet).getByRole('button', { name: 'Take photo' }));
      expect(await within(sheet).findByRole('button', { name: 'Retake photo' })).toBeInTheDocument();
      expect(cam.stop).toHaveBeenCalled(); // camera light goes off while reviewing the shot
      getContext.mockRestore();
      toBlob.mockRestore();

      fireEvent.click(within(sheet).getByRole('button', { name: 'Use photo' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(await screen.findByText('Photo taken')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retake photo' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Re-upload' })).not.toBeInTheDocument();
    });

    it('a blocked camera says so and offers an upload instead', async () => {
      fakeCamera(async () => {
        throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      });
      await toFrontStep();
      fireEvent.click(screen.getByRole('button', { name: 'Take photo' }));
      const sheet = await screen.findByRole('dialog', { name: 'Front of your ID' });
      expect(await within(sheet).findByText('Camera is blocked')).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      const pickerClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
      fireEvent.click(within(sheet).getByRole('button', { name: 'Upload a photo instead' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(pickerClick).toHaveBeenCalled();
    });

    it('no camera on the device: no "Try again", just upload', async () => {
      fakeCamera(async () => {
        throw Object.assign(new Error('none'), { name: 'NotFoundError' });
      });
      await toFrontStep();
      fireEvent.click(screen.getByRole('button', { name: 'Take photo' }));
      const sheet = await screen.findByRole('dialog', { name: 'Front of your ID' });
      expect(await within(sheet).findByText('No camera found')).toBeInTheDocument();
      expect(within(sheet).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close camera' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });

  it('existing runners (no ID check record) are not affected', async () => {
    const old = createTestUser({ id: 'usr_old_runner', email: 'old@gmail.com', role: 'provider', hasListing: true });
    useAppStore.setState((s) => ({ users: [...s.users, old] }));
    const session = await mockApi.login('old@gmail.com', 'x');
    expect(session.user.idCheck).toBe('approved');
    expect(providerHomePath(idCheckOf(session.user), true)).toBe('/provider/dashboard');
  });
});

describe('Admin Verification page (ID checks + Express tabs)', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.getState().clearState();
    document.documentElement.removeAttribute('data-nec-workspace');
  });
  afterEach(() => vi.useRealTimers());

  /** n runners waiting; runner i sent their ID (69.5 - 2i) hours ago, so runner 0 is the oldest. */
  function seedQueue(n: number) {
    const runners = Array.from({ length: n }, (_, i) =>
      createTestUser({
        id: `usr_q_${String(i).padStart(2, '0')}`,
        name: `Runner ${String(i).padStart(2, '0')}`,
        email: `q${i}@gmail.com`,
        phone: `+2547000000${String(i).padStart(2, '0')}`,
        role: 'provider',
      }),
    );
    const idChecks = Object.fromEntries(
      runners.map((r, i) => [
        r.id,
        {
          status: 'pending' as const,
          idType: 'national_id' as const,
          idNumber: i === 3 || i === 4 ? '11112222' : String(30000000 + i),
          photos: { front: `blob:f${i}`, back: `blob:b${i}`, selfie: `blob:s${i}` },
          reason: i === 6 ? 'Part of the ID is cut off.' : null,
          submittedAt: new Date(Date.now() - (69.5 - i * 2) * 3600_000).toISOString(),
          reviewedAt: null,
        },
      ]),
    );
    useAppStore.setState({ users: [admin, ...runners], idChecks });
    return runners;
  }

  async function openPage(path = '/admin/verification') {
    await mockApi.login(admin.email, 'x');
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/verification" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  const rowNames = () => screen.queryAllByRole('row', { name: /^ID check for / }).map((r) => r.getAttribute('aria-label')!.slice(13));

  it('shows 20 runners per page, oldest first, with search, filters and counts', async () => {
    seedQueue(25);
    await openPage();
    await waitFor(() => expect(rowNames()).toHaveLength(20));
    expect(rowNames()[0]).toBe('Runner 00');
    expect(screen.getByText('1-20 of 25 runners')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tab', { name: /ID checks/ })).toHaveTextContent('25'));

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(rowNames()).toEqual(['Runner 20', 'Runner 21', 'Runner 22', 'Runner 23', 'Runner 24']));

    // Filters: runners 0-22 waited over a day (23 is at 23.5 h); one was sent again; two share a number.
    const chips = screen.getByRole('group', { name: 'Filter ID checks' });
    expect(within(chips).getByRole('button', { name: /Waiting over 24 h/ })).toHaveTextContent('23');
    fireEvent.click(within(chips).getByRole('button', { name: /Sent again/ }));
    await waitFor(() => expect(rowNames()).toEqual(['Runner 06']));
    fireEvent.click(within(chips).getByRole('button', { name: /Same ID number/ }));
    await waitFor(() => expect(rowNames()).toEqual(['Runner 03', 'Runner 04']));

    // Search by phone (local form) and by ID number.
    fireEvent.click(within(chips).getByRole('button', { name: /^All/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search name, phone or ID number' }), { target: { value: '0700000012' } });
    await waitFor(() => expect(rowNames()).toEqual(['Runner 12']));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search name, phone or ID number' }), { target: { value: '30000017' } });
    await waitFor(() => expect(rowNames()).toEqual(['Runner 17']));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search name, phone or ID number' }), { target: { value: 'nobody' } });
    expect(await screen.findByText('No matches')).toBeInTheDocument();
  }, 30000);

  it('Approve unlocks after the 3 checks; keyboard works; Undo brings the runner back; then it moves on', async () => {
    seedQueue(3);
    await openPage('/admin/verification#ids');
    fireEvent.click(await screen.findByRole('button', { name: 'Review Runner 00' }));
    let panel = await screen.findByRole('dialog', { name: 'Review ID for Runner 00' });
    await waitFor(() => expect(within(panel).getAllByRole('img')).toHaveLength(3));
    expect(within(panel).getByText('1 of 3')).toBeInTheDocument();

    const approve = within(panel).getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    fireEvent.click(within(panel).getByLabelText(/The name matches the account/));
    fireEvent.keyDown(window, { key: '2' });
    expect(approve).toBeDisabled();
    fireEvent.keyDown(window, { key: '3' });
    expect(approve).toBeEnabled();

    // Arrow keys move between runners (and the ticks reset).
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    panel = await screen.findByRole('dialog', { name: 'Review ID for Runner 01' });
    expect(within(panel).getByRole('button', { name: 'Approve' })).toBeDisabled();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    panel = await screen.findByRole('dialog', { name: 'Review ID for Runner 00' });
    await waitFor(() => expect(within(panel).getAllByRole('img')).toHaveLength(3));

    vi.useFakeTimers({ shouldAdvanceTime: true });
    ['1', '2', '3', 'a'].forEach((key) => fireEvent.keyDown(window, { key }));
    // Approved without a pop-up; the next runner opens.
    expect(await screen.findByRole('dialog', { name: 'Review ID for Runner 01' })).toBeInTheDocument();
    expect(undoToast()).toHaveTextContent('Runner 00 approved.');
    await waitFor(() => expect(screen.getByRole('tab', { name: /ID checks/ })).toHaveTextContent(/ID checks\s*2$/));

    fireEvent.click(within(undoToast()).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('dialog', { name: 'Review ID for Runner 00' })).toBeInTheDocument();
    expect(undoToast()).toHaveTextContent('Undone. Runner 00 is back in the queue.');
    await act(async () => {
      vi.advanceTimersByTime(7000);
    });
    expect(useAppStore.getState().idChecks?.usr_q_00?.status).toBe('pending');

    // Approve for real this time.
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('img')).toHaveLength(3));
    ['1', '2', '3', 'a'].forEach((key) => fireEvent.keyDown(window, { key }));
    await act(async () => {
      vi.advanceTimersByTime(6100);
    });
    await waitFor(() => expect(useAppStore.getState().idChecks?.usr_q_00?.status).toBe('approved'));

    // Esc closes the panel.
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(rowNames()).toEqual(['Runner 01', 'Runner 02']));
  }, 30000);

  it('a decision still waiting for Undo is sent when the admin leaves the page', async () => {
    seedQueue(2);
    const { unmount } = await openPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Review Runner 01' }));
    const panel = await screen.findByRole('dialog', { name: 'Review ID for Runner 01' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask to re-upload' }));
    fireEvent.click(within(panel).getByLabelText('Part of the ID is cut off.'));
    fireEvent.click(within(panel).getByRole('button', { name: 'Send request' }));
    expect(useAppStore.getState().idChecks?.usr_q_01?.status).toBe('pending');
    unmount();
    await waitFor(() => expect(useAppStore.getState().idChecks?.usr_q_01?.status).toBe('reupload'));
    expect(useAppStore.getState().idChecks?.usr_q_01?.reason).toBe('Part of the ID is cut off.');
  }, 30000);

  it('#express opens the Express tab; switching tabs updates the link', async () => {
    seedQueue(1);
    await openPage('/admin/verification#express');
    const expressTab = await screen.findByRole('tab', { name: /Express requests/ });
    expect(expressTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Review policy' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Express summary' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /ID checks/ }));
    expect(await screen.findByRole('row', { name: 'ID check for Runner 00' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review policy' })).not.toBeInTheDocument();
  }, 30000);
  it('Reject needs a reason; it shows under Reviewed with the photos, and can be reopened', async () => {
    seedQueue(2);
    await openPage();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Review Runner 00' }));
    let panel = await screen.findByRole('dialog', { name: 'Review ID for Runner 00' });
    await waitFor(() => expect(within(panel).getAllByRole('img')).toHaveLength(3));

    // X opens the reject form; a reason is needed.
    fireEvent.keyDown(window, { key: 'x' });
    expect(within(panel).getByText('Why are you rejecting this ID?')).toBeInTheDocument();
    const rejectBtn = within(panel).getByRole('button', { name: 'Reject ID' });
    expect(rejectBtn).toBeDisabled();
    fireEvent.click(within(panel).getByLabelText('Something else (explain in the note).'));
    expect(rejectBtn).toBeDisabled(); // "something else" needs the note
    fireEvent.click(within(panel).getByLabelText('The ID belongs to someone else.'));
    fireEvent.click(rejectBtn);
    expect(undoToast()).toHaveTextContent("Runner 00's ID was rejected.");
    await act(async () => {
      vi.advanceTimersByTime(6100);
    });
    await waitFor(() => expect(useAppStore.getState().idChecks?.usr_q_00?.status).toBe('rejected'));
    vi.useRealTimers();
    expect(useAppStore.getState().idChecks?.usr_q_00?.reason).toBe('The ID belongs to someone else.');
    const note = useAppStore.getState().notifications.find((n) => n.userId === 'usr_q_00' && n.kind === 'id_check_rejected');
    expect(note?.message).toBe('Your ID was not accepted: The ID belongs to someone else.');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Reviewed: the decision, who made it, and the photos (read-only).
    fireEvent.click(screen.getByRole('button', { name: 'Reviewed' }));
    const row = await screen.findByRole('row', { name: 'Reviewed ID for Runner 00' });
    expect(within(row).getByText('Rejected')).toBeInTheDocument();
    expect(within(row).getByText('by Grace Admin')).toBeInTheDocument();
    const chips = screen.getByRole('group', { name: 'Filter reviewed IDs' });
    expect(within(chips).getByRole('button', { name: /Rejected/ })).toHaveTextContent('1');
    fireEvent.click(within(chips).getByRole('button', { name: /Approved/ }));
    expect(await screen.findByText('Nothing matches this search or filter.', { exact: false })).toBeInTheDocument();
    fireEvent.click(within(chips).getByRole('button', { name: /^All/ }));

    fireEvent.click(await screen.findByRole('button', { name: 'View Runner 00' }));
    panel = await screen.findByRole('dialog', { name: 'ID record for Runner 00' });
    await waitFor(() => expect(within(panel).getAllByRole('img')).toHaveLength(3));
    expect(within(panel).getByText('30000000')).toBeInTheDocument();
    expect(within(panel).getByText('The ID belongs to someone else.')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();

    // Rejected by mistake: let them send again.
    fireEvent.click(within(panel).getByRole('button', { name: 'Let them send again' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Reopen ID check' }));
    await waitFor(() => expect(useAppStore.getState().idChecks?.usr_q_00?.status).toBe('reupload'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const row2 = await screen.findByRole('row', { name: 'Reviewed ID for Runner 00' });
    await waitFor(() => expect(within(row2).getByText('Asked to re-upload')).toBeInTheDocument());

    // Back to Waiting: Runner 01 is still there.
    fireEvent.click(screen.getByRole('button', { name: /^Waiting/ }));
    await waitFor(() => expect(rowNames()).toEqual(['Runner 01']));
  }, 30000);
});
