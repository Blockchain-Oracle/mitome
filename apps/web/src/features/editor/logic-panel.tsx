import { useState } from 'react';
import { AlertTriangleIcon, ArrowRightIcon, CalculatorIcon, GitBranchIcon, LinkIcon, PlusIcon, Trash2Icon, VariableIcon, XIcon } from 'lucide-react';
import { LIMITS, OTHER_CHOICE_ID, type Action, type Block, type Condition, type FormDocument, type LogicRule, type Operator, type Variable } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { cn } from '@mitome/ui/lib/utils';
import { newBlockId, specOf } from './blocks';

type Update = (change: (d: FormDocument) => FormDocument) => void;

/** What a condition can test, and how its value is entered. */
type RefKind = 'text' | 'number' | 'date' | 'choice' | 'choices' | 'boolean';
interface RefOption {
  id: string;
  label: string;
  group: 'Questions' | 'Hidden fields' | 'Variables';
  kind: RefKind;
  choices?: { id: string; label: string }[];
}

const OPERATORS: Record<RefKind, Operator[]> = {
  text: ['is', 'is_not', 'contains', 'does_not_contain', 'starts_with', 'ends_with', 'is_answered', 'is_not_answered'],
  number: ['is', 'is_not', 'greater_than', 'less_than', 'at_least', 'at_most', 'is_answered', 'is_not_answered'],
  date: ['is', 'is_not', 'greater_than', 'less_than', 'is_answered', 'is_not_answered'],
  choice: ['is', 'is_not', 'is_answered', 'is_not_answered'],
  choices: ['includes_any', 'includes_all', 'is_answered', 'is_not_answered'],
  boolean: ['is', 'is_not'],
};

const OP_LABEL = (op: Operator, kind: RefKind): string =>
  ({
    is: 'is',
    is_not: 'is not',
    contains: 'contains',
    does_not_contain: 'does not contain',
    starts_with: 'starts with',
    ends_with: 'ends with',
    greater_than: kind === 'date' ? 'is after' : 'is more than',
    less_than: kind === 'date' ? 'is before' : 'is less than',
    at_least: 'is at least',
    at_most: 'is at most',
    is_answered: 'is answered',
    is_not_answered: 'is not answered',
    includes_any: 'includes any of',
    includes_all: 'includes all of',
  })[op];

const NO_VALUE: Operator[] = ['is_answered', 'is_not_answered'];

function refKindOf(b: Block): RefKind | null {
  switch (b.type) {
    case 'number':
    case 'rating':
    case 'opinion_scale':
      return 'number';
    case 'date':
      return 'date';
    case 'single_choice':
    case 'dropdown':
      return 'choice';
    case 'multiple_choice':
      return 'choices';
    case 'yes_no':
    case 'consent':
      return 'boolean';
    case 'statement':
    case 'verification':
    case 'file_upload':
      return null;
    default:
      return 'text';
  }
}

/** Everything a rule leaving `fromIndex` can look at: questions up to it, hidden fields, variables. */
function refOptions(doc: FormDocument, fromIndex: number): RefOption[] {
  const questions = doc.blocks.slice(0, fromIndex + 1).flatMap((b): RefOption[] => {
    const kind = refKindOf(b);
    if (!kind) return [];
    const choices = 'choices' in b ? [...b.choices, ...('allowOther' in b && b.allowOther ? [{ id: OTHER_CHOICE_ID, label: 'Other' }] : [])] : undefined;
    return [{ id: b.id, label: b.title || specOf(b).label, group: 'Questions', kind, choices }];
  });
  return [
    ...questions,
    ...doc.hiddenFields.map((h): RefOption => ({ id: h.id, label: h.name, group: 'Hidden fields', kind: 'text' })),
    ...doc.variables.map((v): RefOption => ({ id: v.id, label: v.name, group: 'Variables', kind: 'number' })),
  ];
}

const short = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Logic: when someone leaves a question, rules decide where they go next and
 * update variables. Rules run in order; the first matching jump wins; with no
 * jump, people go to the next block. Jumps only go forward, so a form can't loop.
 */
export function LogicPanel({ doc, update, link }: { doc: FormDocument; update: Update; /** The form's public link, to show hidden fields in it. */ link: string }) {
  const firstWithRules = doc.blocks.find((b) => doc.logic.some((r) => r.from === b.id));
  const [selected, setSelected] = useState<string | 'variables' | 'hidden'>(firstWithRules?.id ?? doc.blocks[0]?.id ?? 'variables');
  const index = doc.blocks.findIndex((b) => b.id === selected);
  const block = doc.blocks[index];

  const rulesFor = (id: string) => doc.logic.filter((r) => r.from === id);
  const setRule = (rule: LogicRule) => update((d) => ({ ...d, logic: d.logic.map((r) => (r.id === rule.id ? rule : r)) }));
  const removeRule = (id: string) => update((d) => ({ ...d, logic: d.logic.filter((r) => r.id !== id) }));
  const addRule = (from: string) => {
    const nextTarget = doc.blocks[index + 1]?.id ?? doc.endings[0]!.id;
    update((d) => ({ ...d, logic: [...d.logic, { id: newBlockId('rule'), from, match: 'all', conditions: [], actions: [{ type: 'jump', to: nextTarget }] }] }));
  };

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="w-72 shrink-0 overflow-y-auto border-r bg-sidebar/40 p-2">
        <button
          type="button"
          onClick={() => setSelected('variables')}
          className={cn('mb-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted', selected === 'variables' && 'bg-muted font-medium')}
        >
          <VariableIcon className="size-4 text-muted-foreground" />
          Variables
          {doc.variables.length > 0 && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{doc.variables.length}</span>}
        </button>
        <button
          type="button"
          onClick={() => setSelected('hidden')}
          className={cn('mb-2 -mt-1.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted', selected === 'hidden' && 'bg-muted font-medium')}
        >
          <LinkIcon className="size-4 text-muted-foreground" />
          Hidden fields
          {doc.hiddenFields.length > 0 && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{doc.hiddenFields.length}</span>}
        </button>
        <p className="px-2 pb-1 text-xs text-muted-foreground">When leaving…</p>
        {doc.blocks.map((b, i) => {
          const Icon = specOf(b).icon;
          const n = rulesFor(b.id).length;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelected(b.id)}
              className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted', selected === b.id && 'bg-muted font-medium')}
            >
              <span className="w-4 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <Icon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{b.title || specOf(b).label}</span>
              {n > 0 && (
                <span className="flex items-center gap-0.5 text-xs text-foreground tabular-nums">
                  <GitBranchIcon className="size-3" />
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {selected === 'variables' ? (
            <VariablesEditor doc={doc} update={update} />
          ) : selected === 'hidden' ? (
            <HiddenFieldsEditor doc={doc} update={update} link={link} />
          ) : block ? (
            <>
              <header className="space-y-1">
                <p className="text-xs text-muted-foreground">When someone leaves {index + 1}</p>
                <h2 className="text-lg font-medium text-pretty">{block.title || specOf(block).label}</h2>
              </header>
              {rulesFor(block.id).length === 0 && (
                <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No rules: people go on to {doc.blocks[index + 1] ? `“${short(doc.blocks[index + 1]!.title)}”` : 'the ending'}.
                </p>
              )}
              {rulesFor(block.id).map((rule, i) => (
                <RuleCard key={rule.id} n={i + 1} rule={rule} doc={doc} fromIndex={index} onChange={setRule} onRemove={() => removeRule(rule.id)} />
              ))}
              <Button variant="outline" onClick={() => addRule(block.id)}>
                <PlusIcon />
                Add a rule
              </Button>
              {rulesFor(block.id).length > 1 && <p className="text-xs text-muted-foreground">Rules run top to bottom. Every matching rule updates variables; the first matching “go to” decides where people go.</p>}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Add questions first, then decide where people go.</p>
          )}
        </div>
      </main>
    </div>
  );
}

function RuleCard({ n, rule, doc, fromIndex, onChange, onRemove }: { n: number; rule: LogicRule; doc: FormDocument; fromIndex: number; onChange: (r: LogicRule) => void; onRemove: () => void }) {
  const refs = refOptions(doc, fromIndex);
  const later = doc.blocks.slice(fromIndex + 1);
  const setCondition = (i: number, c: Condition) => onChange({ ...rule, conditions: rule.conditions.map((x, j) => (j === i ? c : x)) });
  const setAction = (i: number, a: Action) => onChange({ ...rule, actions: rule.actions.map((x, j) => (j === i ? a : x)) });
  const firstRef = refs.find((r) => r.id === doc.blocks[fromIndex]?.id) ?? refs[0];

  const jump = rule.actions.find((a): a is Extract<Action, { type: 'jump' }> => a.type === 'jump');
  const skipped = jump ? later.slice(0, Math.max(0, later.findIndex((b) => b.id === jump.to))).filter((b) => b.type === 'verification') : [];
  const skippedToEnd = jump && doc.endings.some((e) => e.id === jump.to) ? later.filter((b) => b.type === 'verification') : [];
  const skippedChecks = [...skipped, ...skippedToEnd];

  return (
    <section className="space-y-4 rounded-xl border bg-background p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Rule {n}</p>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete rule ${n}`} onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </div>

      <div className="space-y-2">
        {rule.conditions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Always</p>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            If
            <Select value={rule.match} onValueChange={(m) => onChange({ ...rule, match: m as LogicRule['match'] })}>
              <SelectTrigger size="sm" className="w-20" aria-label="Match">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">all</SelectItem>
                <SelectItem value="any">any</SelectItem>
              </SelectContent>
            </Select>
            of these are true:
          </div>
        )}
        {rule.conditions.map((c, i) => (
          <ConditionRow key={i} condition={c} refs={refs} onChange={(next) => setCondition(i, next)} onRemove={() => onChange({ ...rule, conditions: rule.conditions.filter((_, j) => j !== i) })} />
        ))}
        {refs.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => firstRef && onChange({ ...rule, conditions: [...rule.conditions, { ref: firstRef.id, operator: OPERATORS[firstRef.kind][0]!, value: firstRef.kind === 'boolean' ? true : undefined }] })}
          >
            <PlusIcon />
            Add a condition
          </Button>
        )}
      </div>

      <div className="space-y-2 border-t pt-3">
        <p className="text-sm text-muted-foreground">Then</p>
        {rule.actions.map((a, i) =>
          a.type === 'jump' ? (
            <div key={i} className="flex items-center gap-2">
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="shrink-0 text-sm">Go to</span>
              <Select value={a.to} onValueChange={(to) => setAction(i, { type: 'jump', to })}>
                <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="Go to">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Questions</SelectLabel>
                    {later.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {doc.blocks.indexOf(b) + 1}. {short(b.title || specOf(b).label)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>Endings</SelectLabel>
                    {doc.endings.map((e, k) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.type === 'thank_you' ? short(e.title) : `Redirect: ${short(e.url, 36)}`}
                        {doc.endings.length > 1 ? ` (ending ${k + 1})` : ''}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <RemoveButton onClick={() => onChange({ ...rule, actions: rule.actions.filter((_, j) => j !== i) })} disabled={rule.actions.length === 1} />
            </div>
          ) : (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <CalculatorIcon className="size-4 shrink-0 text-muted-foreground" />
              <Select value={a.op} onValueChange={(op) => setAction(i, { ...a, op: op as typeof a.op })}>
                <SelectTrigger size="sm" className="w-28" aria-label="Calculation">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="add">Add</SelectItem>
                  <SelectItem value="subtract">Subtract</SelectItem>
                  <SelectItem value="multiply">Multiply by</SelectItem>
                  <SelectItem value="divide">Divide by</SelectItem>
                  <SelectItem value="set">Set to</SelectItem>
                </SelectContent>
              </Select>
              <Input type="number" value={a.value} onChange={(e) => setAction(i, { ...a, value: Number(e.target.value) || 0 })} className="h-8 w-20" aria-label="Amount" />
              <span className="text-sm">{a.op === 'set' ? 'for' : a.op === 'add' ? 'to' : a.op === 'subtract' ? 'from' : 'on'}</span>
              <Select value={a.variable} onValueChange={(variable) => setAction(i, { ...a, variable })}>
                <SelectTrigger size="sm" className="w-36" aria-label="Variable">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {doc.variables.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <RemoveButton onClick={() => onChange({ ...rule, actions: rule.actions.filter((_, j) => j !== i) })} disabled={rule.actions.length === 1} />
            </div>
          ),
        )}
        <div className="flex gap-1">
          {!jump && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ ...rule, actions: [...rule.actions, { type: 'jump', to: later[0]?.id ?? doc.endings[0]!.id }] })}>
              <ArrowRightIcon />
              Go to…
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={doc.variables.length === 0}
            title={doc.variables.length === 0 ? 'Add a variable first' : undefined}
            onClick={() => onChange({ ...rule, actions: [...rule.actions, { type: 'calculate', variable: doc.variables[0]!.id, op: 'add', value: 1 }] })}
          >
            <CalculatorIcon />
            Calculate
          </Button>
        </div>
        {skippedChecks.length > 0 && (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
            This skips {skippedChecks.map((b) => `“${short(b.title, 30)}”`).join(', ')}. People still have to pass every check: they’re taken to it before they can send their answer.
          </p>
        )}
      </div>
    </section>
  );
}

function RemoveButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={onClick} disabled={disabled}>
      <XIcon />
    </Button>
  );
}

function ConditionRow({ condition: c, refs, onChange, onRemove }: { condition: Condition; refs: RefOption[]; onChange: (c: Condition) => void; onRemove: () => void }) {
  const ref = refs.find((r) => r.id === c.ref);
  const kind = ref?.kind ?? 'text';
  const groups = (['Questions', 'Hidden fields', 'Variables'] as const).map((g) => [g, refs.filter((r) => r.group === g)] as const).filter(([, rs]) => rs.length);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-2">
      <Select
        value={c.ref}
        onValueChange={(id) => {
          const r = refs.find((x) => x.id === id)!;
          onChange({ ref: id, operator: OPERATORS[r.kind][0]!, value: r.kind === 'boolean' ? true : undefined });
        }}
      >
        <SelectTrigger size="sm" className="max-w-56 min-w-0" aria-label="Question">
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {groups.map(([g, rs]) => (
            <SelectGroup key={g}>
              <SelectLabel>{g}</SelectLabel>
              {rs.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {short(r.label, 40)}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <Select value={c.operator} onValueChange={(op) => onChange({ ...c, operator: op as Operator, value: NO_VALUE.includes(op as Operator) ? undefined : c.value })}>
        <SelectTrigger size="sm" className="w-40" aria-label="Operator">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPERATORS[kind].map((op) => (
            <SelectItem key={op} value={op}>
              {OP_LABEL(op, kind)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!NO_VALUE.includes(c.operator) && <ValueInput kind={kind} refOption={ref} value={c.value} onChange={(value) => onChange({ ...c, value })} />}
      <span className="ml-auto">
        <RemoveButton onClick={onRemove} />
      </span>
    </div>
  );
}

function ValueInput({ kind, refOption, value, onChange }: { kind: RefKind; refOption?: RefOption; value: Condition['value']; onChange: (v: Condition['value']) => void }) {
  if (kind === 'boolean')
    return (
      <Select value={value === false ? 'no' : 'yes'} onValueChange={(v) => onChange(v === 'yes')}>
        <SelectTrigger size="sm" className="w-24" aria-label="Value">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="yes">Yes</SelectItem>
          <SelectItem value="no">No</SelectItem>
        </SelectContent>
      </Select>
    );
  if (kind === 'choice')
    return (
      <Select value={typeof value === 'string' ? value : ''} onValueChange={onChange}>
        <SelectTrigger size="sm" className="max-w-48 min-w-0" aria-label="Value">
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {refOption?.choices?.map((ch) => (
            <SelectItem key={ch.id} value={ch.id}>
              {short(ch.label, 36)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  if (kind === 'choices') {
    const picked = new Set(Array.isArray(value) ? value : []);
    return (
      <div className="flex flex-wrap gap-1">
        {refOption?.choices?.map((ch) => (
          <button
            key={ch.id}
            type="button"
            aria-pressed={picked.has(ch.id)}
            onClick={() => {
              const next = new Set(picked);
              if (next.has(ch.id)) next.delete(ch.id);
              else next.add(ch.id);
              onChange([...next]);
            }}
            className={cn('rounded-md border px-2 py-1 text-xs transition-colors', picked.has(ch.id) ? 'border-foreground bg-foreground text-background' : 'bg-background hover:bg-muted')}
          >
            {short(ch.label, 24)}
          </button>
        ))}
      </div>
    );
  }
  return (
    <Input
      type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'}
      value={value === undefined || Array.isArray(value) || typeof value === 'boolean' ? '' : String(value)}
      onChange={(e) => onChange(kind === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value)}
      className="h-8 w-40"
      aria-label="Value"
    />
  );
}

function VariablesEditor({ doc, update }: { doc: FormDocument; update: Update }) {
  const setVar = (v: Variable) => update((d) => ({ ...d, variables: d.variables.map((x) => (x.id === v.id ? v : x)) }));
  const used = (id: string) => doc.logic.some((r) => r.actions.some((a) => a.type === 'calculate' && a.variable === id) || r.conditions.some((c) => c.ref === id));
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-medium">Variables</h2>
        <p className="text-sm text-muted-foreground">Numbers your rules calculate as people answer, such as a score. They’re saved with each answer, and rules can branch on them.</p>
      </header>
      {doc.variables.map((v) => (
        <div key={v.id} className="flex items-center gap-2">
          <Input
            value={v.name}
            onChange={(e) => setVar({ ...v, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '').slice(0, 40) || v.name })}
            aria-label="Variable name"
            className="flex-1 font-mono text-sm"
          />
          <span className="text-sm text-muted-foreground">starts at</span>
          <Input type="number" value={v.initial} onChange={(e) => setVar({ ...v, initial: Number(e.target.value) || 0 })} className="w-24" aria-label="Starting value" />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Delete ${v.name}`}
            disabled={used(v.id)}
            title={used(v.id) ? 'A rule uses this variable' : undefined}
            onClick={() => update((d) => ({ ...d, variables: d.variables.filter((x) => x.id !== v.id) }))}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        onClick={() => update((d) => ({ ...d, variables: [...d.variables, { id: newBlockId('var'), name: d.variables.some((x) => x.name === 'score') ? `score_${d.variables.length + 1}` : 'score', initial: 0 }] }))}
      >
        <PlusIcon />
        Add a variable
      </Button>
    </div>
  );
}

/** A name a link can carry (?ref=launch): lower case, digits and underscores, starting with a letter. */
const fieldName = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '').slice(0, 40);

/**
 * Hidden fields: values the form's link carries (?ref=newsletter), saved with each answer and
 * usable in rules. People answering never see them; embeds fill them with data-mitome-hidden.
 */
function HiddenFieldsEditor({ doc, update, link }: { doc: FormDocument; update: Update; link: string }) {
  const used = (id: string) => doc.logic.some((r) => r.conditions.some((c) => c.ref === id));
  const setName = (id: string, name: string) => update((d) => ({ ...d, hiddenFields: d.hiddenFields.map((h) => (h.id === id ? { ...h, name } : h)) }));
  const add = () =>
    update((d) => {
      const taken = new Set(d.hiddenFields.map((h) => h.name));
      const name = ['ref', 'source', 'campaign', 'utm_source'].find((n) => !taken.has(n)) ?? `field_${d.hiddenFields.length + 1}`;
      return { ...d, hiddenFields: [...d.hiddenFields, { id: newBlockId('hf'), name }] };
    });
  const example = doc.hiddenFields.length ? `${link}?${doc.hiddenFields.map((h) => `${h.name}=…`).join('&')}` : `${link}?ref=newsletter`;
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-medium">Hidden fields</h2>
        <p className="text-sm text-muted-foreground">Values your link carries, such as where people came from. They’re saved with each answer, people don’t see them, and rules can branch on them.</p>
      </header>
      {doc.hiddenFields.map((h) => {
        const duplicate = doc.hiddenFields.some((x) => x.id !== h.id && x.name === h.name);
        return (
          <div key={h.id} className="space-y-1">
            <div className="flex items-center gap-2">
              <Input
                value={h.name}
                onChange={(e) => setName(h.id, fieldName(e.target.value) || h.name)}
                aria-label="Hidden field name"
                aria-invalid={duplicate || undefined}
                className="flex-1 font-mono text-sm"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${h.name}`}
                disabled={used(h.id)}
                title={used(h.id) ? 'A rule uses this field' : undefined}
                onClick={() => update((d) => ({ ...d, hiddenFields: d.hiddenFields.filter((x) => x.id !== h.id) }))}
              >
                <Trash2Icon />
              </Button>
            </div>
            {duplicate && <p className="text-xs text-destructive">Two fields can’t share a name.</p>}
          </div>
        );
      })}
      <Button variant="outline" onClick={add} disabled={doc.hiddenFields.length >= LIMITS.hiddenFields}>
        <PlusIcon />
        Add a hidden field
      </Button>
      <div className="space-y-1.5 rounded-xl border bg-muted/40 p-4">
        <p className="text-xs font-medium text-muted-foreground">Your link with them</p>
        <p className="font-mono text-xs break-all">{example}</p>
        <p className="text-xs text-muted-foreground">In an embed, add <span className="font-mono">data-mitome-hidden=&quot;ref=site&quot;</span> to the element.</p>
      </div>
    </div>
  );
}
