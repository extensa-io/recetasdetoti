'use client';

import { useEffect, useState } from 'react';
import styles from './RecipeContent.module.css';
import { advanceSection, INITIAL_SECTION_STATE } from '@/lib/recipe-sections';

interface RecipeContentProps {
  slug: string;
  content: string;
  onProgressChange?: (ingredients: Set<number>, steps: Set<number>) => void;
  resetTrigger?: number;
}

interface Section {
  type: 'heading' | 'text' | 'ingredient' | 'step' | 'note' | 'empty';
  content: string;
  level?: number;
  index?: number;
}

export function RecipeContent({ slug, content, onProgressChange, resetTrigger }: RecipeContentProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (resetTrigger && resetTrigger > 0) {
      setCheckedIngredients(new Set());
      setCheckedSteps(new Set());
      onProgressChange?.(new Set(), new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTrigger]);

  useEffect(() => {
    async function loadProgress() {
      try {
        const response = await fetch(`/api/recipes/${slug}/progress`);
        const data = await response.json();
        if (data.success && data.data) {
          const ingredients = new Set<number>(data.data.checkedIngredients || []);
          const steps = new Set<number>(data.data.checkedSteps || []);
          setCheckedIngredients(ingredients);
          setCheckedSteps(steps);
          onProgressChange?.(ingredients, steps);
        }
      } catch (error) {
        console.error('Failed to load progress:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const saveProgress = async (ingredients: Set<number>, steps: Set<number>) => {
    try {
      await fetch(`/api/recipes/${slug}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkedIngredients: Array.from(ingredients),
          checkedSteps: Array.from(steps),
        }),
      });
    } catch (error) {
      console.error('Failed to save progress:', error);
    }
  };

  const toggleIngredient = (index: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      void saveProgress(next, checkedSteps);
      onProgressChange?.(next, checkedSteps);
      return next;
    });
  };

  const toggleStep = (index: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      void saveProgress(checkedIngredients, next);
      onProgressChange?.(checkedIngredients, next);
      return next;
    });
  };

  if (isLoading) {
    return <div className={styles.loading}>Loading recipe...</div>;
  }

  const sections = parseContent(content);

  // Render sections, grouping consecutive ingredients into one box
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < sections.length) {
    const s = sections[i];

    if (s.type === 'note') {
      const lines: string[] = [];
      while (i < sections.length && (sections[i].type === 'note' || sections[i].type === 'empty')) {
        lines.push(sections[i].content);
        i++;
      }
      nodes.push(<NotesMarkdown key={`notes-${i}`} markdown={lines.join('\n')} />);
    } else if (s.type === 'ingredient') {
      // Collect all consecutive ingredients into one bordered box
      const items: Section[] = [];
      while (i < sections.length && sections[i].type === 'ingredient') {
        items.push(sections[i++]);
      }
      nodes.push(
        <div key={`ing-group-${items[0].index}`} className={styles.ingredientsBox}>
          {items.map((item) => {
            const checked = checkedIngredients.has(item.index!);
            return (
              <div
                key={item.index}
                className={`${styles.ingredientItem} ${checked ? styles.checked : ''}`}
              >
                <input
                  type="checkbox"
                  id={`ingredient-${item.index}`}
                  checked={checked}
                  onChange={() => toggleIngredient(item.index!)}
                  className={styles.checkbox}
                />
                <label
                  htmlFor={`ingredient-${item.index}`}
                  className={checked ? styles.checked : ''}
                >
                  {item.content}
                </label>
              </div>
            );
          })}
        </div>
      );
    } else if (s.type === 'step') {
      const checked = checkedSteps.has(s.index!);
      nodes.push(
        <div
          key={`step-${s.index}`}
          className={`${styles.stepCard} ${checked ? styles.stepDone : ''}`}
        >
          <input
            type="checkbox"
            id={`step-${s.index}`}
            checked={checked}
            onChange={() => toggleStep(s.index!)}
            className={styles.checkbox}
          />
          <label
            htmlFor={`step-${s.index}`}
            className={`${styles.stepLabel} ${checked ? styles.checked : ''}`}
          >
            <span className={styles.stepNumber}>{s.index! + 1}.</span>
            {s.content}
          </label>
        </div>
      );
      i++;
    } else {
      switch (s.type) {
        case 'heading': {
          const Tag = `h${s.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
          nodes.push(
            <Tag key={i} className={styles[`h${s.level}` as keyof typeof styles]}>
              {s.content}
            </Tag>
          );
          break;
        }
        case 'text':
          nodes.push(<p key={i} className={styles.text}>{s.content}</p>);
          break;
        case 'empty':
          nodes.push(<br key={i} />);
          break;
        default:
          nodes.push(<p key={i} className={styles.text}>{s.content}</p>);
      }
      i++;
    }
  }

  return <div className={styles.content}>{nodes}</div>;
}

function parseContent(content: string): Section[] {
  const lines = content.split('\n');
  const sections: Section[] = [];
  let ingredientIndex = 0;
  let stepIndex = 0;
  let state = INITIAL_SECTION_STATE;
  let notesLevel: number | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)/);

    if (headingMatch) {
      const depth = headingMatch[1].length;
      const heading = headingMatch[2];

      // Deeper headings belong to the Notes markdown; a peer or parent heading
      // starts a new recipe section.
      if (notesLevel !== null && depth > notesLevel) {
        sections.push({ type: 'note', content: line.trimEnd() });
        continue;
      }
      if (notesLevel !== null && depth <= notesLevel) notesLevel = null;

      if (/^notes?(?:\s|:|[-–—]|$)/i.test(heading)) notesLevel = depth;

      // The recipe renderer supports up to h4 (markdown ##); deeper headings
      // outside Notes remain ordinary content.
      if (depth <= 3) {
        // `#` renders as h2 so the page's own h1 stays the title.
        sections.push({ type: 'heading', content: heading, level: depth + 1 });

        const previous = state;
        state = advanceSection(heading, depth, previous);
        // Only restart numbering when a section actually opens, so sub-groups
        // inside one section keep unique progress indices.
        if (state.section === 'ingredients' && previous.section !== 'ingredients') ingredientIndex = 0;
        if (state.section === 'steps' && previous.section !== 'steps') stepIndex = 0;
      } else {
        sections.push({ type: 'text', content: trimmed });
      }
      continue;
    }

    if (notesLevel !== null) {
      sections.push({ type: 'note', content: line.trimEnd() });
      continue;
    }

    if (trimmed === '') {
      sections.push({ type: 'empty', content: '' });
      continue;
    }

    // Keep Markdown table rows together for the block renderer instead of
    // flattening each row into a separate paragraph.
    if (isMarkdownTableRow(trimmed)) {
      sections.push({ type: 'note', content: line.trimEnd() });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const content = trimmed.slice(2);
      if (state.section === 'ingredients') {
        sections.push({ type: 'ingredient', content, index: ingredientIndex++ });
      } else if (state.section === 'steps') {
        sections.push({ type: 'step', content, index: stepIndex++ });
      } else {
        sections.push({ type: 'text', content: trimmed });
      }
      continue;
    }

    const numberedMatch = trimmed.match(/^\d+\.\s+(.+)/);
    if (numberedMatch) {
      const content = numberedMatch[1];
      sections.push({ type: 'step', content, index: stepIndex++ });
      if (state.section !== 'steps') state = { section: 'steps', level: state.level };
      continue;
    }

    sections.push({ type: 'text', content: trimmed });
  }

  return sections;
}

function NotesMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    if (!lines[index].trim()) {
      index++;
      continue;
    }

    const headerCells = splitMarkdownTableRow(lines[index]);
    const separatorCells = index + 1 < lines.length
      ? splitMarkdownTableRow(lines[index + 1])
      : null;
    if (
      headerCells && separatorCells &&
      separatorCells.length === headerCells.length &&
      separatorCells.every((cell) => /^:?-{3,}:?$/.test(cell))
    ) {
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length) {
        const cells = splitMarkdownTableRow(lines[index]);
        if (!cells || !lines[index].trim()) break;
        rows.push(cells);
        index++;
      }
      blocks.push(
        <div key={`table-${index}`} className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>{headerCells.map((cell, cellIndex) => (
                <th key={cellIndex} scope="col" className={styles[getTableAlignment(separatorCells[cellIndex])]}>
                  {renderInlineMarkdown(cell)}
                </th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headerCells.map((_, cellIndex) => (
                    <td key={cellIndex} className={styles[getTableAlignment(separatorCells[cellIndex])]}>
                      {renderInlineMarkdown(row[cellIndex] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const heading = lines[index].match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 6);
      const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(<Tag key={`heading-${index}`} className={styles.noteHeading}>{renderInlineMarkdown(heading[2])}</Tag>);
      index++;
      continue;
    }

    const listMatch = lines[index].match(/^\s{0,3}([-+*]|\d+\.)\s+(.+)/);
    if (listMatch) {
      const ordered = /^\d+\./.test(listMatch[1]);
      const items: React.ReactNode[] = [];
      while (index < lines.length) {
        const item = lines[index].match(/^\s{0,3}([-+*]|\d+\.)\s+(.+)/);
        if (!item || /^\d+\./.test(item[1]) !== ordered) break;
        items.push(<li key={index}>{renderInlineMarkdown(item[2])}</li>);
        index++;
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(<List key={`list-${index}`} className={styles.noteList}>{items}</List>);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      if (paragraph.length > 0 && (/^\s{0,3}#{1,6}\s+/.test(lines[index]) || /^\s{0,3}([-+*]|\d+\.)\s+/.test(lines[index]))) break;
      paragraph.push(lines[index].trim());
      index++;
    }
    blocks.push(
      <p key={`paragraph-${index}`} className={styles.noteParagraph}>
        {paragraph.map((line, lineIndex) => (
          <span key={lineIndex}>
            {lineIndex > 0 && <br />}
            {renderInlineMarkdown(line)}
          </span>
        ))}
      </p>
    );
  }

  return <div className={styles.notes}>{blocks}</div>;
}

function isMarkdownTableRow(line: string): boolean {
  return splitMarkdownTableRow(line) !== null;
}

function splitMarkdownTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  return cells.length > 1 ? cells : null;
}

function getTableAlignment(separator: string): 'alignLeft' | 'alignCenter' | 'alignRight' {
  if (separator.startsWith(':') && separator.endsWith(':')) return 'alignCenter';
  if (separator.endsWith(':')) return 'alignRight';
  return 'alignLeft';
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const pattern = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('[')) {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)!;
      nodes.push(<a key={match.index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>);
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={match.index}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={match.index}>{token.slice(1, -1)}</code>);
    } else {
      nodes.push(<em key={match.index}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}
