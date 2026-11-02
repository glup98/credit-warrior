import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExpenseScheduleDrawer } from './expense-schedule-drawer';
import { useExpenseSchedule, useExpense } from '@/hooks/queries/use-expenses';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { ExpenseRead, ExpenseScheduleResponse } from '@/types/api.types';

vi.mock('@/hooks/queries/use-expenses', () => ({
  useExpenseSchedule: vi.fn(),
  useExpense: vi.fn(),
}));

vi.mock('@/hooks/use-media-query', () => ({
  useMediaQuery: vi.fn(),
}));

vi.mock('@/features/refunds/components/expense-refunds-block', () => ({
  ExpenseRefundsBlock: ({ onRegister }: { onRegister?: () => void }) => (
    <div data-testid="expense-refunds-block">
      <button type="button" onClick={() => onRegister?.()}>
        Registrar devolución
      </button>
    </div>
  ),
}));

vi.mock('@/features/refunds/components/refund-form-dialog', () => ({
  RefundFormDialog: ({ open }: { open?: boolean }) =>
    open ? <div data-testid="refund-form-dialog" /> : null,
}));

const mockExpense: ExpenseRead = {
  id: '11111111-1111-4111-8111-111111111111',
  card_id: '22222222-2222-4222-8222-222222222222',
  description: 'Supermercado Líder',
  total_amount: '120000',
  purchase_date: '2026-10-16',
  installments_count: 3,
  first_billing_override: null,
  notes: null,
  splits: [],
  created_at: '2026-10-16T12:00:00Z',
  updated_at: '2026-10-16T12:00:00Z',
};

const mockScheduleData: ExpenseScheduleResponse = {
  expense_id: '11111111-1111-4111-8111-111111111111',
  description: 'Supermercado Líder',
  card_id: '22222222-2222-4222-8222-222222222222',
  card_name: 'Visa Santander',
  currency: 'CLP',
  total_amount: '120000',
  installments_count: 3,
  schedule: [
    {
      installment_number: 1,
      installments_count: 3,
      installment_label: '1/3',
      statement_period: '2026-10',
      payment_period: '2026-11',
      closing_date: '2026-10-25',
      due_date: '2026-11-10',
      installment_amount: '40000',
      person_shares: [
        {
          person_id: 'p1',
          person_name: 'Anyi Rojas',
          amount: '20000',
        },
        {
          person_id: 'p2',
          person_name: 'Augusto Soto',
          amount: '20000',
        },
      ],
    },
    {
      installment_number: 2,
      installments_count: 3,
      installment_label: '2/3',
      statement_period: '2026-11',
      payment_period: '2026-12',
      closing_date: '2026-11-25',
      due_date: '2026-12-10',
      installment_amount: '40000',
      person_shares: [
        {
          person_id: 'p1',
          person_name: 'Anyi Rojas',
          amount: '20000',
        },
        {
          person_id: 'p2',
          person_name: 'Augusto Soto',
          amount: '20000',
        },
      ],
    },
    {
      installment_number: 3,
      installments_count: 3,
      installment_label: '3/3',
      statement_period: '2026-12',
      payment_period: '2027-01',
      closing_date: '2026-12-25',
      due_date: '2027-01-10',
      installment_amount: '40000',
      person_shares: [
        {
          person_id: 'p1',
          person_name: 'Anyi Rojas',
          amount: '20000',
        },
        {
          person_id: 'p2',
          person_name: 'Augusto Soto',
          amount: '20000',
        },
      ],
    },
  ],
};

describe('ExpenseScheduleDrawer Component (Spec 005 T4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useMediaQuery).mockReturnValue(true); // Desktop mode por defecto
    vi.mocked(useExpense).mockReturnValue({
      data: mockExpense,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpense>);
  });

  it('muestra skeleton de carga cuando useExpenseSchedule está cargando', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-skeleton')).toBeInTheDocument();
  });

  it('muestra la cabecera completa con datos del gasto y monto total', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    // Título y comercio
    expect(screen.getByText(/cronograma de amortización/i)).toBeInTheDocument();
    expect(screen.getByText('Supermercado Líder')).toBeInTheDocument();

    // Tarjeta y divisa
    expect(screen.getByText('Visa Santander')).toBeInTheDocument();
    expect(screen.getByText('CLP')).toBeInTheDocument();

    // Total y cuotas
    expect(screen.getByText('$120.000')).toBeInTheDocument();
    expect(screen.getByText(/3 cuotas/i)).toBeInTheDocument();
  });

  it('renderiza la tabla con cada cuota oficial, fechas deterministas y desglose por persona', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    // Etiquetas de cuota
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('2/3')).toBeInTheDocument();
    expect(screen.getByText('3/3')).toBeInTheDocument();

    // Fechas deterministas (corte y vencimiento de la cuota 1)
    expect(screen.getByText('25 oct 2026')).toBeInTheDocument();
    expect(screen.getByText('10 nov 2026')).toBeInTheDocument();

    // Desglose por persona
    expect(screen.getAllByText(/Anyi Rojas/i).length).toBe(3);
    expect(screen.getAllByText(/Augusto Soto/i).length).toBe(3);
  });

  it('resalta la cuota vigente con badge "Próximo pago" cuando payment_period coincide con activePeriod', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
        activePeriod="2026-11"
      />,
    );

    // Solo debe haber un badge de "Próximo pago" para la cuota 1
    const nextPayBadges = screen.getAllByText(/próximo pago/i);
    expect(nextPayBadges).toHaveLength(1);
  });

  it('muestra la nota informativa al pie indicando que los cálculos provienen del backend', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/los cronogramas y absorción de residuos de redondeo son calculados y proyectados exclusivamente por el servidor/i),
    ).toBeInTheDocument();
  });

  it('muestra estado de error con botón de reintento si la consulta falla', async () => {
    const user = userEvent.setup();
    const mockRefetch = vi.fn();

    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mockRefetch,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/no se pudo cargar el cronograma de amortización/i),
    ).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /reintentar/i });
    await user.click(retryBtn);

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('se adapta a vista móvil (< 768px) renderizando Drawer en lugar de Dialog', () => {
    vi.mocked(useMediaQuery).mockReturnValue(false); // Mobile mode

    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Supermercado Líder')).toBeInTheDocument();
  });

  it('mantiene el monto bruto y oculta la cobertura cuando no hay devoluciones EXTERNAL', () => {
    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('columnheader', { name: /^monto$/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^desglose$/i })).toBeInTheDocument();
    expect(screen.queryByText(/bruto/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/-\$[\d.]+ devolución/i)).not.toBeInTheDocument();
  });

  it('muestra el monto neto, la cobertura negativa, el bruto y la cuota cubierta', () => {
    const coveredSchedule: ExpenseScheduleResponse = {
      ...mockScheduleData,
      schedule: [
        {
          ...mockScheduleData.schedule[0],
          external_refund_applied: '-10000',
          net_amount: '30000',
        },
        {
          ...mockScheduleData.schedule[1],
          external_refund_applied: '-30000',
          net_amount: '10000',
        },
        {
          ...mockScheduleData.schedule[2],
          external_refund_applied: '-40000',
          net_amount: '0',
        },
      ],
    };

    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: coveredSchedule,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('columnheader', { name: /monto neto/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /desglose bruto/i })).toBeInTheDocument();
    expect(screen.getByText('$30.000')).toBeInTheDocument();
    expect(screen.getByText(/-\$10\.000 devolución/i)).toBeInTheDocument();
    expect(screen.getAllByText(/bruto \$40\.000/i)).toHaveLength(3);
    expect(screen.getByText('Cubierta')).toBeInTheDocument();
  });

  it('renderiza el bloque de devoluciones y abre el formulario precargado', async () => {
    const user = userEvent.setup();

    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId('expense-refunds-block')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /registrar devolución/i }));

    expect(screen.getByTestId('refund-form-dialog')).toBeInTheDocument();
  });

  it('no renderiza el bloque de devoluciones si el detalle del gasto no está disponible', () => {
    vi.mocked(useExpense).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    } as unknown as ReturnType<typeof useExpense>);

    vi.mocked(useExpenseSchedule).mockReturnValue({
      data: mockScheduleData,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenseSchedule>);

    render(
      <ExpenseScheduleDrawer
        expenseId={mockScheduleData.expense_id}
        open={true}
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('expense-refunds-block')).not.toBeInTheDocument();
  });
});
