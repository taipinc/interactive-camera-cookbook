import { useEffect, useRef, useState } from 'react';
import type { Recipe } from '../recipes/index.ts';

/** The Recipes menu in the top bar: loads an example setup in place of the board. */
export function RecipesMenu({ recipes, onLoad }: { recipes: Recipe[]; onLoad(r: Recipe): void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof MouseEvent && root.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="recipes" ref={root}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Recipes
      </button>
      {open && (
        <ul className="recipes-menu" role="menu" aria-label="Recipes">
          {recipes.map((recipe) => (
            <li key={recipe.id} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onLoad(recipe);
                  setOpen(false);
                }}
              >
                <span className="add-name">{recipe.name}</span>
                <span className="add-description">{recipe.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
