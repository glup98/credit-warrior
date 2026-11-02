import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ActiveInstallmentsSection } from './active-installments-section';
import type { ActiveInstallmentItem, CardRead, PersonRead } from '@/types/api.types';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

const mockCardsMap = new Map<string, CardRead>([
  [
    'card-1',
    {
      id: 'card-1',
      name: 'Banco Santander',
      last_four_digits: '1234',
      currency: 'CLP',
      closing_day: 16,
      due_day: 5,
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ],
  [
    'card-2',
    {
      id: 'card-2',
      name: 'Bci Visa USD',
      last_four_digits: '5678',
      currency: 'USD',
      closing_day: 20,
      due_day: 10,
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ],
]);

const mockPersonsMap = new Map<string, PersonRead>([
  [
    'p-1',
    {
      id: 'p-1',
      name: 'Glup',
      color_hex: '#10B981',
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ],
  [
    'p-2',
    {
      id: 'p-2',
      name: 'Ada Lovelace',
      color_hex: '#8B5CF6',
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ],
]);

const mockActiveInstallments: ActiveInstallmentItem[] = [
  {
    expense_id: 'exp-1',
    description: 'Supermercado Líder',
    card_id: 'card-1',
    card_name: 'Banco Santander',
    currency: 'CLP',
    purchase_date: '2026-10-15',
    installment_number: 1,
    installments_count: 3,
    installment_label: '1/3',
    installment_amount: '50000',
    person_shares: [
      { person_id: 'p-1', person_name: 'Glup', amount: '25000' },
      { person_id: 'p-2', person_name: 'Ada Lovelace', amount: '25000' },
    ],
  },
  {
    expense_id: 'exp-2',
    description: 'Servidor Cloud',
    card_id: 'card-2',
    card_name: 'Bci Visa USD',
    currency: 'USD',
    purchase_date: '2026-10-10',
    installment_number: 2,
    installments_count: 6,
    installment_label: '2/6',
    installment_amount: '45.50',
    person_shares: [
      { person_id: 'p-1', person_name: 'Glup', amount: '45.50' },
    ],
  },
];

describe('ActiveInstallmentsSection Component', () => {
  it('renders section title "Cuotas activas del período"', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={mockActiveInstallments}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/cuotas activas del período/i)).toBeInTheDocument();
  });

  it('renders active installments details: concept, card, currency, label, date and installment amount', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={mockActiveInstallments}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Supermercado Líder')).toBeInTheDocument();
    expect(screen.getByText('Servidor Cloud')).toBeInTheDocument();

    expect(screen.getAllByText('Banco Santander').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bci Visa USD').length).toBeGreaterThan(0);

    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('2/6')).toBeInTheDocument();

    expect(screen.getByText('15 oct 2026')).toBeInTheDocument();
    expect(screen.getByText('10 oct 2026')).toBeInTheDocument();

    expect(screen.getByText('$50.000')).toBeInTheDocument();
    expect(screen.getAllByText('US$45.50')).toHaveLength(2);
  });

  it('resolves and masks card last_four_digits from cardsMap', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={mockActiveInstallments}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('•••• 1234')).toBeInTheDocument();
    expect(screen.getByText('•••• 5678')).toBeInTheDocument();
  });

  it('renders participant shares with names and individual share amounts', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={mockActiveInstallments}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    const glupChips = screen.getAllByText('Glup');
    expect(glupChips.length).toBeGreaterThanOrEqual(1);

    expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$25.000')).toHaveLength(2);
  });

  it('renders accessible "Ver cronograma" buttons and opens ExpenseScheduleDrawer on click', async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={mockActiveInstallments}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    const scheduleButtons = screen.getAllByRole('button', { name: /ver cronograma/i });
    expect(scheduleButtons).toHaveLength(2);

    // Al hacer clic abre el drawer adaptativo con role="dialog"
    await user.click(scheduleButtons[0]!);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('renders empty state when activeInstallments is empty', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={[]}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText(/no hay cuotas activas este mes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no se registran compras ni cuotas pendientes para el período seleccionado/i),
    ).toBeInTheDocument();
  });
});

function renderSection(
  activeInstallments: ActiveInstallmentItem[] = mockActiveInstallments,
) {
  const queryClient = createTestQueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveInstallmentsSection
        activeInstallments={activeInstallments}
        cardsMap={mockCardsMap}
        personsMap={mockPersonsMap}
        currentPeriod="2026-11"
      />
    </QueryClientProvider>,
  );
}

describe('ActiveInstallmentsSection filters and sorting', () => {
  it('filters installments by person and updates the visible count', async () => {
    const user = userEvent.setup();
    renderSection();

    expect(screen.getByText(/2 de 2 cuotas/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/filtrar cuotas por persona/i),
      'p-2',
    );

    expect(screen.getByText('Supermercado Líder')).toBeInTheDocument();
    expect(screen.queryByText('Servidor Cloud')).not.toBeInTheDocument();
    expect(screen.getByText(/1 de 2 cuotas/i)).toBeInTheDocument();
  });

  it('filters installments by card', async () => {
    const user = userEvent.setup();
    renderSection();

    await user.selectOptions(
      screen.getByLabelText(/filtrar cuotas por tarjeta/i),
      'card-2',
    );

    const items = screen.getAllByTestId('active-installment-item');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('Servidor Cloud');
    expect(screen.queryByText('Supermercado Líder')).not.toBeInTheDocument();
  });

  it('sorts by amount ascending and descending', async () => {
    const user = userEvent.setup();
    renderSection();

    const sortSelect = screen.getByLabelText(/ordenar cuotas/i);

    await user.selectOptions(sortSelect, 'amount-asc');
    let items = screen.getAllByTestId('active-installment-item');
    expect(items[0]).toHaveTextContent('Servidor Cloud');
    expect(items[1]).toHaveTextContent('Supermercado Líder');

    await user.selectOptions(sortSelect, 'amount-desc');
    items = screen.getAllByTestId('active-installment-item');
    expect(items[0]).toHaveTextContent('Supermercado Líder');
    expect(items[1]).toHaveTextContent('Servidor Cloud');
  });

  it('sorts by purchase date ascending and descending', async () => {
    const user = userEvent.setup();
    renderSection();

    const sortSelect = screen.getByLabelText(/ordenar cuotas/i);

    await user.selectOptions(sortSelect, 'date-asc');
    let items = screen.getAllByTestId('active-installment-item');
    expect(items[0]).toHaveTextContent('Servidor Cloud');
    expect(items[1]).toHaveTextContent('Supermercado Líder');

    await user.selectOptions(sortSelect, 'date-desc');
    items = screen.getAllByTestId('active-installment-item');
    expect(items[0]).toHaveTextContent('Supermercado Líder');
    expect(items[1]).toHaveTextContent('Servidor Cloud');
  });

  it('shows a filtered empty state and restores the list when resetting filters', async () => {
    const user = userEvent.setup();
    renderSection();

    await user.selectOptions(
      screen.getByLabelText(/filtrar cuotas por persona/i),
      'p-2',
    );
    await user.selectOptions(
      screen.getByLabelText(/filtrar cuotas por tarjeta/i),
      'card-2',
    );

    expect(
      screen.getByText(/no hay cuotas con estos filtros/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/0 de 2 cuotas/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /restablecer filtros/i }),
    );

    expect(screen.getAllByTestId('active-installment-item')).toHaveLength(2);
    expect(screen.getByText(/2 de 2 cuotas/i)).toBeInTheDocument();
  });

  it('clears active filters from the filter bar', async () => {
    const user = userEvent.setup();
    renderSection();

    await user.selectOptions(
      screen.getByLabelText(/filtrar cuotas por persona/i),
      'p-1',
    );

    await user.click(screen.getByRole('button', { name: /limpiar filtros/i }));

    expect(screen.getAllByTestId('active-installment-item')).toHaveLength(2);
    expect(screen.getByLabelText(/filtrar cuotas por persona/i)).toHaveValue('');
  });

  it('renders the net amount, coverage, gross amount and Cubierta badge when covered', () => {
    const queryClient = createTestQueryClient();
    const coveredInstallment: ActiveInstallmentItem = {
      ...mockActiveInstallments[0],
      external_refund_applied: '-50000',
      net_amount: '0',
    };

    render(
      <QueryClientProvider client={queryClient}>
        <ActiveInstallmentsSection
          activeInstallments={[coveredInstallment]}
          cardsMap={mockCardsMap}
          personsMap={mockPersonsMap}
          currentPeriod="2026-11"
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('$0')).toBeInTheDocument();
    expect(screen.getByText(/-\$50\.000 devolución/i)).toBeInTheDocument();
    expect(screen.getByText(/bruto \$50\.000/i)).toBeInTheDocument();
    expect(screen.getByText('Cubierta')).toBeInTheDocument();
    expect(screen.getByText(/reparto bruto/i)).toBeInTheDocument();
  });

  it('keeps the gross amount and hides coverage labels when there is no refund', () => {
    renderSection();

    expect(screen.getByText('$50.000')).toBeInTheDocument();
    expect(screen.queryByText(/devolución/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/reparto bruto/i)).not.toBeInTheDocument();
  });
});
