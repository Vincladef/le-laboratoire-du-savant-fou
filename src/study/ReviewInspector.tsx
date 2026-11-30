import { Link2, X } from 'lucide-react';
import {
  difficultyLabels,
  priorityLabels,
  type Difficulty,
  type MemoryPassage,
  type Priority,
} from '../shared/learning';
import { groupTone } from './group-palette';

const grades: Difficulty[] = ['hard', 'medium', 'easy'];
const priorities: Priority[] = ['high', 'medium', 'low'];
const gradeKeys: Record<string, string> = { hard: '1', medium: '2', easy: '3' };

/** Only the active question exposes its evaluation controls; the rich text is
 * left intact. One panel serves all the occurrences of a linked question.
 */
export function ReviewInspector({
  passage,
  number,
  groupCount = 1,
  busy = false,
  onDifficulty,
  onPriority,
  onClose,
}: {
  passage: MemoryPassage;
  number: number;
  groupCount?: number;
  busy?: boolean;
  onDifficulty: (difficulty: Difficulty) => void;
  onPriority: (priority: Priority) => void;
  onClose: () => void;
}) {
  const grouped = Boolean(passage.groupId && groupCount > 1);
  return (
    <aside
      className={
        'review-inspector' + (grouped ? ' review-tone-' + groupTone(passage.groupId!) : '')
      }
      aria-label={'Évaluation du passage ' + number}
    >
      <div className="review-inspector-heading">
        <div className="review-inspector-main">
          {grouped && (
            <span className="review-inspector-group">
              <Link2 aria-hidden size={13} strokeWidth={2.1} />
              {groupCount} occurrences liées
            </span>
          )}
          <p className="review-inspector-answer" title={passage.quote}>
            {passage.quote}
          </p>
        </div>
        <button
          className="review-inspector-close"
          type="button"
          aria-label="Fermer l’évaluation"
          title="Fermer l’évaluation"
          onClick={onClose}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="review-inspector-field">
        <span className="review-inspector-field-label">Priorité</span>
        <div
          className="review-inspector-priorities review-inspector-choices"
          role="group"
          aria-label={'Priorité du passage ' + number}
        >
          {priorities.map((priority) => (
            <button
              key={priority}
              type="button"
              data-priority={priority}
              className={'review-grade' + (passage.priority === priority ? ' is-current' : '')}
              aria-label={
                'Priorité ' + priorityLabels[priority].toLowerCase() + ' du passage ' + number
              }
              aria-pressed={passage.priority === priority}
              disabled={busy}
              onClick={() => {
                if (priority !== passage.priority) onPriority(priority);
              }}
            >
              <span>{priorityLabels[priority]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="review-inspector-field">
        <span className="review-inspector-field-label">Difficulté</span>
        <div
          className="review-inspector-grade review-inspector-choices"
          role="group"
          aria-label={'Difficulté du passage ' + number}
        >
          {grades.map((grade) => (
            <button
              key={grade}
              type="button"
              data-grade={grade}
              className={'review-grade' + (passage.difficulty === grade ? ' is-current' : '')}
              aria-label={
                'Évaluer ' + difficultyLabels[grade].toLowerCase() + ' le passage ' + number
              }
              aria-pressed={passage.difficulty === grade}
              disabled={busy}
              onClick={() => {
                if (grade !== passage.difficulty) onDifficulty(grade);
              }}
            >
              <span>{difficultyLabels[grade]}</span>
              <kbd aria-hidden="true">{gradeKeys[grade]}</kbd>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
