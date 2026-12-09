import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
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
    expect(screen.getByRole('button', { name: /Upload a file instead/ })).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vid-file-input'), { target: { files: [jpeg('front.jpg')] } });
    await screen.findByText('Looks good');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Back
    await screen.findByRole('heading', { name: 'Back of your ID' });
    fireEvent.change(screen.getByTestId('vid-camera-input'), { target: { files: [jpeg('back.jpg')] } });
    await screen.findByText('Looks good');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Selfie: a PDF is refused
    await screen.findByRole('heading', { name: 'A selfie holding your ID' });
    fireEvent.change(screen.getByTestId('vid-file-input'), {
      target: { files: [new File(['%PDF'], 'id.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText('Use a photo (JPG, PNG or WebP).')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vid-file-input'), { target: { files: [jpeg('selfie.jpg')] } });
    await screen.findByText('Looks good');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Review
    await screen.findByRole('heading', { name: 'Ready to send?' });
    expect(screen.getByText('32145678')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retake Front' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retake Back' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retake Selfie' })).toBeInTheDocument();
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
    await screen.findByText('Looks good');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'A selfie holding your ID' });
  });

  it('admin asks for a re-upload with a reason; the runner sees it, sends again, gets approved, then sets up a listing', async () => {
    const runner = await registerRunner('flow@gmail.com');
    await sendIdAs('flow@gmail.com');

    // Admin: the card sits above the Express queue.
    await mockApi.login(admin.email, 'x');
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/verification']}>
        <Routes>
          <Route path="/admin/verification" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    const card = (await screen.findByRole('heading', { name: 'ID checks' })).closest('section')!;
    const queue = screen.getByRole('heading', { name: 'Verification queue' });
    expect(card.compareDocumentPosition(queue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const row = await within(card).findByRole('article', { name: 'ID check for Kevin Mwangi' });
    expect(within(row).getByText('National ID · 32145678')).toBeInTheDocument();
    expect(within(row).getAllByRole('img')).toHaveLength(3);

    fireEvent.click(within(row).getByRole('button', { name: 'Ask to re-upload' }));
    const dlg = await screen.findByRole('dialog', { hidden: true });
    fireEvent.click(within(dlg).getByLabelText('A photo is blurry or too dark.'));
    fireEvent.change(within(dlg).getByLabelText(/Add a note/), { target: { value: 'Retake the back.' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Ask to re-upload', hidden: true }));
    await waitFor(() =>
      expect(within(card).queryByRole('article', { name: 'ID check for Kevin Mwangi' })).not.toBeInTheDocument(),
    );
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
    })())[0];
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
  });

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

  it('existing runners (no ID check record) are not affected', async () => {
    const old = createTestUser({ id: 'usr_old_runner', email: 'old@gmail.com', role: 'provider', hasListing: true });
    useAppStore.setState((s) => ({ users: [...s.users, old] }));
    const session = await mockApi.login('old@gmail.com', 'x');
    expect(session.user.idCheck).toBe('approved');
    expect(providerHomePath(idCheckOf(session.user), true)).toBe('/provider/dashboard');
  });
});
