import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RefundItemsSection } from './refund-items-section';
import type { CardRead, RefundItem } from '@/types/api.types';

const mockCardsMap = new Map<string, CardRead>([
  [
    'card-1',
    {
      id: 'card-1',
      name: 'Visa Santander',
      last_four_digits: '1234',
      currency: 'CLP',
      closing_day: 25,
      due_day: 10,
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ],
]);

const linkedItem: RefundItem = {
  refund_id: 'refund-1',
  card_id: 'card-1',
  card_name: 'Visa Santander',
  expense_id: 'exp-1',
  description: 'Refrigerador',
  amount: '-10000',
  destination: 'EXTERNAL',
  refund_date: '2026-10-20',
  notes: 'Devolución parcial',
};

const cardLevelItem: RefundItem = {
  refund_id: 'refund-2',
  card_id: 'card-1',
  card_name: 'Visa Santander',
  expense_id: null,
  description: 'Bonificación del emisor',
  amount: '-5000',
  destination: 'CARD',
  refund_date: '2026-11-01',
  notes: null,
};

describe('RefundItemsSection', () => {
  it('renders nothing when there are no refunds in the period', () => {
    const { container } = render(
      <RefundItemsSection refundItems={[]} cardsMap={mockCardsMap} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders every refund as a negative line with card, date, destination and notes', () => {
    render(
      <RefundItemsSection
        refundItems={[linkedItem, cardLevelItem]}
        cardsMap={mockCardsMap}
      />,
    );

    expect(screen.getByText(/devoluciones del período/i)).toBeInTheDocument();
    expect(screen.getByText('-$10.000')).toBeInTheDocument();
    expect(screen.getByText('-$5.000')).toBeInTheDocument();
    expect(screen.getByText('Externo')).toBeInTheDocument();
    expect(screen.getByText('Tarjeta')).toBeInTheDocument();
    expect(screen.getAllByText(/visa santander/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('20 oct 2026')).toBeInTheDocument();
    expect(screen.getByText('Devolución parcial')).toBeInTheDocument();
  });

  it('links a linked refund to the filtered expense list', () => {
    render(
      <RefundItemsSection refundItems={[linkedItem]} cardsMap={mockCardsMap} />,
    );

    const link = screen.getByRole('link', { name: /refrigerador/i });
    expect(link).toHaveAttribute(
      'href',
      `/expenses?card_id=card-1&q=${encodeURIComponent('Refrigerador')}`,
    );
  });

  it('labels a card-level refund without a link', () => {
    render(
      <RefundItemsSection
        refundItems={[cardLevelItem]}
        cardsMap={mockCardsMap}
      />,
    );

    expect(screen.getByText(/devolución de tarjeta/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /bonificación/i })).not.toBeInTheDocument();
  });

  it('clarifies that the line shows the full refund and is not summed again', () => {
    render(
      <RefundItemsSection refundItems={[linkedItem]} cardsMap={mockCardsMap} />,
    );

    expect(
      screen.getByText(/monto completo de la devolución/i),
    ).toBeInTheDocument();
  });
});
