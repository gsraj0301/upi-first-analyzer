import { useCallback, useEffect, useMemo, useState } from 'react'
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

function formatPaise(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

const RULE_FIELDS = [
  { value: 'counterparty', label: 'Counterparty' },
  { value: 'narration', label: 'Narration' },
  { value: 'vpa', label: 'VPA' },
]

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
      setError('Choose a category.')
      return
    }
    if (saveRule && !rulePattern.trim()) {
      setError('Rule pattern cannot be empty.')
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
        csrf
      )
      await onSaved(response.transaction, response.saved_rule)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update category.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="rounded-xl border border-hisaab-border bg-white p-4" data-testid="category-txn">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-hisaab-paper px-2 py-0.5 text-xs font-semibold uppercase text-hisaab-muted">
            {txn.source_side}
          </span>
          <span className="text-xs text-hisaab-muted">{txn.txn_date || '—'} · {txn.channel}</span>
          {txn.is_fee && (
            <span className="rounded-md bg-hisaab-amber-bg px-2 py-0.5 text-xs font-semibold text-hisaab-amber">
              Fee
            </span>
          )}
        </div>
        <span className={`tabular-nums ${txn.direction === 'credit' ? 'font-semibold text-hisaab-teal' : 'font-semibold text-hisaab-ink'}`}>
          {txn.direction === 'credit' ? '+' : '−'}
          {formatPaise(txn.amount_paise)}
        </span>
      </div>
      <p className="mt-2 break-words text-sm text-hisaab-ink">{txn.narration_raw}</p>
      <p className="mt-1 text-xs text-hisaab-muted">
        {txn.counterparty ? `Counterparty: ${txn.counterparty}` : 'No counterparty'}
        {txn.vpa ? ` · VPA: ${txn.vpa}` : ''}
        {txn.ref_id ? ` · Ref: ${txn.ref_id}` : ''}
      </p>
      <p className="mt-2 text-xs text-hisaab-muted">
        Current: <span className="font-semibold text-hisaab-ink">{categoryLabel(txn.category_id)}</span>
        {txn.category_source ? ` (${txn.category_source}${txn.category_rule ? ` · ${txn.category_rule}` : ''})` : ''}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor={`cat-${txn.id}`} className="block text-xs font-medium text-hisaab-muted mb-1">
            Change category
          </label>
          <select
            id={`cat-${txn.id}`}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
          >
            <option value="">Uncategorised</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={saving || !categoryId}
          onClick={handleSave}
          className={`rounded-lg px-3 py-2 text-sm font-semibold ${
            saving || !categoryId
              ? 'bg-slate-400 text-white cursor-not-allowed'
              : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
          }`}
        >
          {saving ? 'Saving…' : 'Save category'}
        </button>
      </div>
      <div className="mt-2 flex items-start gap-2">
        <input
          id={`save-rule-${txn.id}`}
          type="checkbox"
          checked={saveRule}
          onChange={() => setSaveRule(!saveRule)}
          className="mt-0.5 rounded border-hisaab-border bg-hisaab-paper text-hisaab-ink"
        />
        <label htmlFor={`save-rule-${txn.id}`} className="text-xs text-hisaab-ink">
          Save a rule so future transactions like this get this category
        </label>
      </div>
      {saveRule && (
        <div className="mt-2 grid gap-2 rounded-lg border border-hisaab-border bg-hisaab-paper p-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`rule-field-${txn.id}`} className="block text-xs font-medium text-hisaab-muted mb-1">
              Rule field
            </label>
            <select
              id={`rule-field-${txn.id}`}
              value={ruleField}
              onChange={(event) => setRuleField(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {RULE_FIELDS.map((field) => (
                <option key={field.value} value={field.value}>
                  {field.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`rule-pattern-${txn.id}`} className="block text-xs font-medium text-hisaab-muted mb-1">
              Rule pattern
            </label>
            <input
              id={`rule-pattern-${txn.id}`}
              value={rulePattern}
              onChange={(event) => setRulePattern(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-hisaab-problem-bg p-2 text-xs text-hisaab-problem">
          {error}
        </p>
      )}
    </article>
  )
}

export default function CategoriesView({ csrf }: { csrf: string }) {
  const [categories, setCategories] = useState<CategoriesResponse | null>(null)
  const [transactions, setTransactions] = useState<TransactionSummary[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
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
      setError(err instanceof ApiError ? err.message : 'Could not load categories.')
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
    const needle = query.trim().toLowerCase()
    if (!needle) return transactions
    return transactions.filter((txn) => {
      const label = categoryDefs.find((category) => category.id === txn.category_id)?.label || ''
      return [txn.narration_raw, txn.counterparty || '', txn.vpa || '', txn.category_id || '', label]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [transactions, query, categoryDefs])

  const handleCreateRule = async () => {
    if (!pattern.trim() || !categoryId) {
      setError('Choose a field, pattern, and category for the rule.')
      return
    }
    const parsedPriority = Number(priority)
    if (!Number.isInteger(parsedPriority)) {
      setError('Priority must be a whole number.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await createCategoryRule(
        { field, pattern: pattern.trim(), category_id: categoryId, priority: parsedPriority },
        csrf
      )
      setPattern('')
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create rule.')
      setLoading(false)
    }
  }

  const handleDeleteRule = async (rule: UserCategoryRule) => {
    setLoading(true)
    setError(null)
    try {
      await deleteCategoryRule(rule.id, csrf)
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete rule.')
      setLoading(false)
    }
  }

  const handleSaved = async (
    updated: TransactionSummary,
    savedRule: UserCategoryRule | null
  ) => {
    setTransactions((previous) =>
      previous.map((txn) => (txn.id === updated.id ? updated : txn))
    )
    try {
      const refreshed = await getCategories(csrf)
      setCategories(refreshed)
    } catch {
      if (savedRule && categories) {
        setCategories({ ...categories, user_rules: [savedRule, ...categories.user_rules] })
      }
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight mb-2">Categories</h1>
      <p className="text-sm text-hisaab-muted mb-6">
        Change a transaction category, save a rule for next time, or manage your rules.
      </p>
      {error && (
        <div role="alert" className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-hisaab-border bg-white p-4 mb-6">
        <h3 className="text-sm font-semibold mb-3">Your rules</h3>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void handleCreateRule()
          }}
          className="grid gap-2 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="new-rule-field" className="block text-xs font-medium text-hisaab-muted mb-1">
              Field
            </label>
            <select
              id="new-rule-field"
              value={field}
              onChange={(event) => setField(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {RULE_FIELDS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-rule-pattern" className="block text-xs font-medium text-hisaab-muted mb-1">
              Pattern
            </label>
            <input
              id="new-rule-pattern"
              value={pattern}
              onChange={(event) => setPattern(event.target.value)}
              placeholder="e.g. SWIGGY"
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-rule-category" className="block text-xs font-medium text-hisaab-muted mb-1">
              Category
            </label>
            <select
              id="new-rule-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {categoryDefs.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-rule-priority" className="block text-xs font-medium text-hisaab-muted mb-1">
              Priority (-100 to 100)
            </label>
            <input
              id="new-rule-priority"
              type="number"
              min={-100}
              max={100}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                loading ? 'bg-slate-400 text-white cursor-not-allowed' : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
              }`}
            >
              Add rule
            </button>
          </div>
        </form>
        <div className="mt-4 space-y-2">
          {userRules.length === 0 ? (
            <p className="text-sm text-hisaab-muted">No user rules yet.</p>
          ) : (
            userRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hisaab-border bg-hisaab-paper p-2.5 text-sm"
              >
                <span className="break-words">
                  <span className="font-mono text-xs text-hisaab-muted">U-{rule.id}</span>{' '}
                  {rule.field} contains <span className="font-semibold">{rule.pattern}</span> →{' '}
                  {categoryDefs.find((category) => category.id === rule.category_id)?.label || rule.category_id}
                  <span className="text-xs text-hisaab-muted"> (priority {rule.priority})</span>
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDeleteRule(rule)}
                  className="rounded-lg border border-hisaab-border bg-hisaab-problem-bg px-2.5 py-1 text-xs font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                >
                  Delete rule
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Transactions ({transactions.length})</h3>
            <p className="text-xs text-hisaab-muted">
              Showing {filtered.length} of {transactions.length}
            </p>
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="category-search" className="block text-xs font-medium text-hisaab-muted mb-1">
              Search transactions
            </label>
            <input
              id="category-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Merchant, narration, category…"
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>
        {loading && transactions.length === 0 ? (
          <p className="rounded-xl border border-hisaab-border bg-white p-4 text-sm text-hisaab-muted">
            Loading transactions…
          </p>
        ) : filtered.length === 0 ? (
          <p className="rounded-xl border border-hisaab-border bg-white p-4 text-sm text-hisaab-muted">
            No transactions found. Upload and confirm documents first.
          </p>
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
    </div>
  )
}
