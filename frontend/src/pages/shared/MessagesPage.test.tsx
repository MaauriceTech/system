import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MessagesPage } from './MessagesPage';
import { useStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import { Errand, Message, User } from '../../types';

vi.mock('../../services/mockApi', () => ({
  mockApi: {
    listMyErrands: vi.fn(),
    listMessages: vi.fn(),
    sendMessage: vi.fn(),
  },
}));

describe('MessagesPage (T-4.5)', () => {
  const customerUser: User = {
    id: 'usr_cust_1',
    name: 'John Njoroge',
    email: 'john.njoroge@example.com',
    phone: '0722123456',
    role: 'customer',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const providerUser: User = {
    id: 'usr_prov_1',
    name: 'Wanjiku Kamau',
    email: 'wanjiku.kamau@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const mockActiveErrand: Errand = {
    id: 'err_chat_1',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Shopping list groceries',
    status: 'accepted',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T09:00:00.000Z',
  };

  const mockCancelledErrand: Errand = {
    id: 'err_chat_2',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Karatina',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Closed delivery',
    status: 'cancelled',
    serviceFee: 400,
    commissionAmount: 40,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-30T09:00:00.000Z',
  };

  const mockConfirmedErrand: Errand = {
    id: 'err_chat_3',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Confirmed grocery errand',
    status: 'confirmed',
    serviceFee: 500,
    commissionAmount: 50,
    completedAt: '2026-10-31T11:00:00.000Z',
    autoConfirmed: false,
    proofUrl: 'https://example.com/proof.jpg',
    createdAt: '2026-10-31T08:00:00.000Z',
  };

  const mockInitialMessages: Message[] = [
    {
      id: 'msg_1',
      errandId: 'err_chat_1',
      senderId: customerUser.id,
      text: 'Hello, please pick ripe avocados if possible.',
      sentAt: '2026-10-31T09:05:00.000Z',
    },
    {
      id: 'msg_2',
      errandId: 'err_chat_1',
      senderId: providerUser.id,
      text: 'Sawa sawa, I will check the best ones at the market.',
      sentAt: '2026-10-31T09:06:00.000Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
      users: [customerUser, providerUser],
      errands: [mockActiveErrand, mockCancelledErrand, mockConfirmedErrand],
      messages: mockInitialMessages,
    });

    vi.mocked(mockApi.listMyErrands).mockResolvedValue([mockActiveErrand, mockCancelledErrand, mockConfirmedErrand]);
    vi.mocked(mockApi.listMessages).mockResolvedValue(mockInitialMessages);
  });

  it('renders conversations list and loads messages for active errand', async () => {
    render(
      <MemoryRouter>
        <MessagesPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /messages & errand chat/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Wanjiku K.' })).toBeInTheDocument();
      expect(screen.getByText(/Hello, please pick ripe avocados if possible/i)).toBeInTheDocument();
      expect(
        screen.getAllByText(/Sawa sawa, I will check the best ones/i).length,
      ).toBeGreaterThan(0);
    });
  });

  it('allows sending a new message and delivers it', async () => {
    const newMsg: Message = {
      id: 'msg_3',
      errandId: 'err_chat_1',
      senderId: customerUser.id,
      text: 'Thank you! Let me know when you reach.',
      sentAt: '2026-10-31T09:10:00.000Z',
    };

    vi.mocked(mockApi.sendMessage).mockResolvedValue(newMsg);

    render(
      <MemoryRouter>
        <MessagesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/type your message/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/type your message/i);
    fireEvent.change(textarea, { target: { value: 'Thank you! Let me know when you reach.' } });

    const sendBtn = screen.getByRole('button', { name: /send message/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(mockApi.sendMessage).toHaveBeenCalledWith(
        mockActiveErrand.id,
        'Thank you! Let me know when you reach.',
      );
      expect(screen.getByText('Thank you! Let me know when you reach.')).toBeInTheDocument();
    });
  });

  it('updates chat thread in real time when realtime event is received', async () => {
    render(
      <MemoryRouter>
        <MessagesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Hello, please pick ripe avocados/i)).toBeInTheDocument();
    });

    const incomingRealtimeMsg: Message = {
      id: 'msg_realtime_4',
      errandId: 'err_chat_1',
      senderId: providerUser.id,
      text: 'I have arrived at the fruit stall!',
      sentAt: '2026-10-31T09:12:00.000Z',
    };

    // Publish realtime event
    realtime.publish('message:created', {
      errandId: 'err_chat_1',
      message: incomingRealtimeMsg,
    });

    await waitFor(() => {
      expect(
        screen.getAllByText('I have arrived at the fruit stall!').length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it('shows closed notice and disables messaging on cancelled errands', async () => {
    render(
      <MemoryRouter initialEntries={['/messages?errandId=err_chat_2']}>
        <MessagesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Chat is closed because this errand was cancelled/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Messaging is disabled for this closed errand/i),
      ).toBeInTheDocument();
    });
  });

  it('supports responsive mobile view switching between conversation list and active chat', async () => {
    render(
      <MemoryRouter initialEntries={['/messages?errandId=err_chat_1']}>
        <MessagesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /back to conversations/i })).toBeInTheDocument();
    });

    const backBtn = screen.getByRole('button', { name: /back to conversations/i });
    fireEvent.click(backBtn);

    expect(screen.getByRole('heading', { name: /active conversations/i })).toBeInTheDocument();
  });

  it('archives chat and disables sending when an errand is confirmed', async () => {
    render(
      <MemoryRouter initialEntries={['/messages?errandId=err_chat_3']}>
        <MessagesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/This errand is completed & confirmed\. Chat is archived\./i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Messaging is disabled\. Errand is completed and confirmed\./i),
      ).toBeInTheDocument();
    });
  });

  it('does not reload conversations list or flash skeletons when clicking another conversation', async () => {
    render(
      <MemoryRouter>
        <MessagesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Hello, please pick ripe avocados/i)).toBeInTheDocument();
    const initialListCalls = vi.mocked(mockApi.listMyErrands).mock.calls.length;

    const cancelledConvBtn = screen
      .getByText(/#chat_2/i)
      .closest('button')!;
    fireEvent.click(cancelledConvBtn);

    expect(await screen.findByText(/Chat is closed because this errand was cancelled/i)).toBeInTheDocument();
    expect(vi.mocked(mockApi.listMyErrands)).toHaveBeenCalledTimes(initialListCalls);
  });
});
