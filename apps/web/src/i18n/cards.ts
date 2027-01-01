// What a drawn card does, in a few words (design-spec.md section 11). The numbers are the card's own, from @game/rules.
import { BOARD, CARDS, type Card, type CardId, type Space } from '@game/rules';
import { uk } from './uk.js';

// `tone`: money that comes or goes.
export function cardEffect(id: CardId, sum: (amount: number) => string): { text: string; tone?: 'up' | 'down' } {
  const card = CARDS.find((one) => one.id === id) as Card;
  switch (card.effect) {
    case 'collect':
      return { text: uk.cards.collect(sum(card.amount)), tone: 'up' };
    case 'pay':
      return { text: uk.cards.pay(sum(card.amount)), tone: 'down' };
    case 'payPerFloor':
      return { text: uk.cards.perFloor(sum(card.amount)), tone: 'down' };
    case 'moveTo':
      return { text: uk.cards.goTo(uk.spaceAcc((BOARD[card.space] as Space).id)) };
    case 'jail':
      return { text: uk.cards.toPound };
  }
}
