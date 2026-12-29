import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ApiError,
  createCategoryRule,
  deleteCategoryRule,
  getCategories,
  listTransactions,
  patchTransactionCategory,
  type CategoriesResponse,
  type CategoryDef,
  type TransactionSummary,
  type UserCategoryRule,
} from '../lib/api'
import { fieldLabel, formatDate, formatDirectionAmount, humanize } from '../lib/format'
import { channelLabel, providerLabel } from '../lib/status'
import { CheckCircleIcon, SearchIcon, TagIcon, TrashIcon } from './Icons'
import { PageHeading } from './PageHeading'
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Select,
  Skeleton,
  StatusChip,
  useToast,
} from './ui'

const RULE_FIELDS = [
  { value: 'counterparty', label: 'Paid to / received from' },
  { value: 'narration', label: 'Narration' },
  { value: 'vpa', label: 'UPI ID' },
]

function fieldLabelForRule(field: string): string {
  return RULE_FIELDS.find((item) => item.value === field)?.label || fieldLabel(field)
}

function TransactionCard({
  txn,
  categories,
  csrf,
  onSaved,
}: {
  txn: TransactionSummary
  categories: CategoryDef[]
  csrf: string
  onSaved: (updated: TransactionSummary, savedRule: UserCategoryRule | null) => Promise<void>
}) {
  const { show } = useToast()
  const [categoryId, setCategoryId] = useState(txn.category_id || '')
  const [saveRule, setSaveRule] = useState(false)
  const [ruleField, setRuleField] = useState(txn.counterparty ? 'counterparty' : 'narration')
  const [rulePattern, setRulePattern] = useState(txn.counterparty || txn.narration_raw)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const categoryLabel = (id: string | null) =>
    categories.find((category) => category.id === id)?.label || id || 'Uncategorised'

  const handleSave = async () => {
    if (!categoryId) {
      setError('Choose a category first.')
      return
    }
    if (saveRule && !rulePattern.trim()) {
      setError('Add a word or phrase to match for the rule.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const response = await patchTransactionCategory(
        txn.id,
        {
          category_id: categoryId,
          ...(saveRule
            ? { save_rule: { field: ruleField, pattern: rulePattern.trim() } }
            : {}),
        },
        csrf,
      )
      await onSaved(response.transaction, response.saved_rule)
      setSaveRule(false)
      show({
        tone: 'success',
        title: 'Category saved',
        message: response.saved_rule
          ? 'Matching payments in this session were updated too, and future runs will use this rule.'
          : undefined,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not update this category.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="rounded-card border border-line bg-white p-5" data-testid="category-txn">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="neutral">{providerLabel(txn.source_side === 'bank' ? 'hdfc' : 'gpay')}</StatusChip>
          <span className="text-xs text-ink-muted">
            {formatDate(txn.txn_date)} · {channelLabel(txn.channel)}
          </span>
          {txn.is_fee && (
            <StatusChip tone="fee" icon={<TagIcon className="h-3.5 w-3.5" />}>
              Bank charge
            </StatusChip>
          )}
        </div>
        <span
          className={`text-base font-semibold tnum ${
            txn.direction === 'credit' ? 'text-matched' : 'text-ink'
          }`}
        >
          {formatDirectionAmount(txn.amount_paise, txn.direction)}
        </span>
      </div>

      <blockquote className="mt-3 border-l-2 border-line pl-3 font-mono text-sm leading-relaxed text-ink">
        {txn.narration_raw}
      </blockquote>
      <p className="mt-2.5 text-xs text-ink-muted">
        {txn.counterparty ? txn.counterparty : 'No counterparty read'}
        {txn.vpa ? ` · ${txn.vpa}` : ''}
        {txn.ref_id ? ` · Ref ${txn.ref_id}` : ''}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-ink-muted">Current category:</span>
        <span className="font-semibold text-ink">{categoryLabel(txn.category_id)}</span>
        {txn.category_source && (
          <span className="text-xs text-ink-muted">
            ({humanize(txn.category_source)}
            {txn.category_rule ? ` · ${txn.category_rule}` : ''})
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Select
          id={`cat-${txn.id}`}
          label="Change category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          size="sm"
        >
          <option value="">Uncategorised</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </Select>
        <Button
          variant="secondary"
          disabled={saving || !categoryId}
          loading={saving}
          onClick={() => void handleSave()}
          className="w-full sm:w-auto"
        >
          {saving ? 'Saving…' : 'Save category'}
        </Button>
      </div>

      <div className="mt-3">
        <Checkbox
          id={`save-rule-${txn.id}`}
          checked={saveRule}
          onChange={() => setSaveRule((value) => !value)}
          label="Always categorise payments like this the same way"
          className="p-3"
        />
      </div>

      {saveRule && (
        <div className="mt-3 grid gap-3 rounded-card border border-line bg-paper p-4 sm:grid-cols-2">
          <Select
            id={`rule-field-${txn.id}`}
            label="Look at this field"
            value={ruleField}
            onChange={(event) => setRuleField(event.target.value)}
            size="sm"
          >
            {RULE_FIELDS.map((field) => (
              <option key={field.value} value={field.value}>
                {field.label}
              </option>
            ))}
          </Select>
          <Input
            id={`rule-pattern-${txn.id}`}
            label="When it contains"
            value={rulePattern}
            onChange={(event) => setRulePattern(event.target.value)}
            size="sm"
            placeholder="e.g. SWIGGY"
          />
        </div>
      )}

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}
    </article>
  )
}

function CategoriesSkeleton() {
  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-10 w-64 max-w-full" />
      <div className="mt-8 rounded-card border border-line bg-white p-5">
        <Skeleton className="h-4 w-32" />
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-11 w-full" />
          ))}
        </div>
      </div>
      <div className="mt-6 space-y-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-40 w-full rounded-card" />
        ))}
      </div>
    </div>
  )
}

export default function CategoriesView({ csrf }: { csrf: string }) {
  const navigate = useNavigate()
  const { show } = useToast()
  const [categories, setCategories] = useState<CategoriesResponse | null>(null)
  const [transactions, setTransactions] = useState<TransactionSummary[]>([])
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const queryTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (queryTimeout.current) clearTimeout(queryTimeout.current)
    queryTimeout.current = setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => {
      if (queryTimeout.current) clearTimeout(queryTimeout.current)
    }
  }, [query])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [field, setField] = useState('counterparty')
  const [pattern, setPattern] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [priority, setPriority] = useState('0')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [categoryResponse, txnResponse] = await Promise.all([
        getCategories(csrf),
        listTransactions(csrf),
      ])
      setCategories(categoryResponse)
      setTransactions(txnResponse.transactions)
      setCategoryId((previous) => previous || categoryResponse.categories[0]?.id || '')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not load your categories.')
    } finally {
      setLoading(false)
    }
  }, [csrf])

  useEffect(() => {
    void load()
  }, [load])

  const categoryDefs = useMemo(() => categories?.categories || [], [categories])
  const userRules = useMemo(() => categories?.user_rules || [], [categories])

  const filtered = useMemo(() => {
    const needle = debouncedQuery.trim().toLowerCase()
    if (!needle) return transactions
    return transactions.filter((txn) => {
      const label = categoryDefs.find((category) => category.id === txn.category_id)?.label || ''
      return [txn.narration_raw, txn.counterparty || '', txn.vpa || '', txn.category_id || '', label]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [transactions, debouncedQuery, categoryDefs])

  const handleCreateRule = async () => {
    if (!pattern.trim() || !categoryId) {
      setError('Choose a field, a word or phrase to match, and a category for the rule.')
      return
    }
    const parsedPriority = Number(priority)
    if (!Number.isInteger(parsedPriority) || parsedPriority < -100 || parsedPriority > 100) {
      setError('Priority must be a whole number from -100 to 100.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await createCategoryRule(
        { field, pattern: pattern.trim(), category_id: categoryId, priority: parsedPriority },
        csrf,
      )
      setPattern('')
      await load()
      show({
        tone: 'success',
        title: 'Rule added',
        message: 'Matching payments in this session were updated, and future runs will use this rule.',
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not add that rule.')
      setLoading(false)
    }
  }

  const handleDeleteRule = async (rule: UserCategoryRule) => {
    setLoading(true)
    setError(null)
    try {
      await deleteCategoryRule(rule.id, csrf)
      await load()
      show({ tone: 'success', title: 'Rule deleted' })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not delete that rule.')
      setLoading(false)
    }
  }

  const handleSaved = async (
    updated: TransactionSummary,
    savedRule: UserCategoryRule | null,
  ) => {
    setTransactions((previous) =>
      previous.map((txn) => (txn.id === updated.id ? updated : txn)),
    )
    try {
      const [refreshedCategories, refreshedTransactions] = await Promise.all([
        getCategories(csrf),
        listTransactions(csrf),
      ])
      setCategories(refreshedCategories)
      setTransactions(refreshedTransactions.transactions)
    } catch {
      if (savedRule && categories) {
        setCategories({ ...categories, user_rules: [savedRule, ...categories.user_rules] })
      }
    }
  }

  if (loading && !categories) return <CategoriesSkeleton />

  const noTransactions = transactions.length === 0

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Categories"
        title="Where your money goes"
        description="Change the category for a payment, or save a simple rule so Hisaab categorises matching payments the same way, including payments already in this session."
      />

      {error && (
        <Alert tone="danger" title="Something needs your attention" className="mb-6">
          {error}
        </Alert>
      )}

      <section className="mb-8 rounded-card border border-line bg-white p-5 sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Your rules</h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Rules are checked in priority order, lowest number first (for example, -10 before 0).
          Adding or deleting a rule updates matching payments already in this session and applies
          to future reconciliation runs. Manual changes without a saved rule stay as you set them.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void handleCreateRule()
          }}
          className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_140px]"
        >
          <Select
            id="new-rule-field"
            label="Look at"
            value={field}
            onChange={(event) => setField(event.target.value)}
            size="sm"
            disabled={loading}
          >
            {RULE_FIELDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <Input
            id="new-rule-pattern"
            label="Contains this text"
            value={pattern}
            onChange={(event) => setPattern(event.target.value)}
            placeholder="e.g. SWIGGY"
            size="sm"
            disabled={loading}
          />
          <Select
            id="new-rule-category"
            label="Use this category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            size="sm"
            disabled={loading}
          >
            {categoryDefs.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </Select>
          <Input
            id="new-rule-priority"
            label="Priority"
            hint="Lower numbers run first."
            type="number"
            min={-100}
            max={100}
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
            size="sm"
            disabled={loading}
          />
          <div className="sm:col-span-2 lg:col-span-4">
            <Button type="submit" disabled={loading} loading={loading && !categories}>
              Add rule
            </Button>
          </div>
        </form>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-ink">
            Saved rules {userRules.length > 0 ? `(${userRules.length})` : ''}
          </h3>
          {userRules.length === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              No saved rules yet. Tick “Always categorise…” on a payment below, or add one above.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {userRules.map((rule) => {
                const ruleCategory =
                  categoryDefs.find((category) => category.id === rule.category_id)?.label ||
                  rule.category_id
                return (
                  <li
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper p-3.5 text-sm"
                  >
                    <span className="min-w-0 break-words text-ink">
                      When <span className="font-semibold">{fieldLabelForRule(rule.field)}</span>{' '}
                      contains <span className="font-semibold">“{rule.pattern}”</span>, use{' '}
                      <span className="font-semibold">{ruleCategory}</span>.
                      <span className="ml-2 text-xs text-ink-muted">
                        Priority {rule.priority}
                      </span>
                    </span>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={loading}
                      onClick={() => void handleDeleteRule(rule)}
                    >
                      <TrashIcon className="h-4 w-4" />
                      Delete rule
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">
              Payments ({transactions.length})
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Showing {filtered.length} of {transactions.length}
            </p>
          </div>
          <div className="w-full sm:w-72">
            <Input
              id="category-search"
              label="Search payments"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Merchant, narration, category…"
              size="sm"
            />
          </div>
        </div>

        {noTransactions ? (
          <div className="rounded-card border border-dashed border-line bg-ruled-paper px-6 py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
              <SearchIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-base font-semibold text-ink">
              No payments to categorise yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-ink-muted">
              Upload and confirm your bank and UPI statements first. Your payments will appear here
              after a reconciliation run.
            </p>
            <Button className="mt-4" onClick={() => navigate('/upload')}>
              Upload statements
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
            <p className="text-sm text-ink-muted">
              No payments match “{debouncedQuery}”. Try a different word.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((txn) => (
              <TransactionCard
                key={`${txn.id}-${txn.category_id || 'none'}-${txn.category_source || ''}-${txn.category_rule || ''}`}
                txn={txn}
                categories={categoryDefs}
                csrf={csrf}
                onSaved={handleSaved}
              />
            ))}
          </div>
        )}
      </section>

      {transactions.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-4 text-sm text-ink-muted">
          <CheckCircleIcon className="h-4 w-4 text-matched" />
          <span>
            Categories are suggestions you can change. Nothing here affects your bank account.
          </span>
        </div>
      )}
    </div>
  )
}
