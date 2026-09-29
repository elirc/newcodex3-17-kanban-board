import { useState } from "react";

type Card = {
  id: string;
  title: string;
  labels: string[];
  assignees: string[];
  dueDate?: string;
};

type List = {
  id: string;
  title: string;
  cards: Card[];
};

const seedLists: List[] = [
  { id: "backlog", title: "Backlog", cards: [{ id: "c1", title: "Audit current IA", labels: ["research"], assignees: ["Sam"] }] },
  { id: "progress", title: "In Progress", cards: [{ id: "c2", title: "Build design system tokens", labels: ["frontend"], assignees: ["Maya"], dueDate: "Aug 12" }] },
  { id: "done", title: "Done", cards: [] }
];

export default function App() {
  const [lists, setLists] = useState(seedLists);
  const [draggedCard, setDraggedCard] = useState<{ cardId: string; fromListId: string } | null>(null);

  function moveCard(toListId: string) {
    if (!draggedCard) return;

    setLists((current) => {
      const source = current.find((list) => list.id === draggedCard.fromListId);
      const card = source?.cards.find((item) => item.id === draggedCard.cardId);
      if (!card) return current;

      return current.map((list) => {
        if (list.id === draggedCard.fromListId) return { ...list, cards: list.cards.filter((item) => item.id !== card.id) };
        if (list.id === toListId) return { ...list, cards: [...list.cards, card] };
        return list;
      });
    });

    setDraggedCard(null);
  }

  return (
    <main className="board-shell">
      <header className="board-header">
        <h1>Website Relaunch</h1>
        <button>Invite</button>
      </header>
      <section className="lists" aria-label="Kanban board">
        {lists.map((list) => (
          <div className="list" key={list.id} onDragOver={(event) => event.preventDefault()} onDrop={() => moveCard(list.id)}>
            <h2>{list.title}</h2>
            {list.cards.map((card) => (
              <article className="card" key={card.id} draggable onDragStart={() => setDraggedCard({ cardId: card.id, fromListId: list.id })}>
                <strong>{card.title}</strong>
                <div className="meta">
                  {card.labels.map((label) => <span key={label}>{label}</span>)}
                  {card.dueDate && <time>{card.dueDate}</time>}
                </div>
                <small>{card.assignees.join(", ")}</small>
              </article>
            ))}
          </div>
        ))}
      </section>
    </main>
  );
}
