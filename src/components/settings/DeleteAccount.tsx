'use client'

import { useState, type FormEvent } from 'react'
import { IoPersonRemoveOutline } from 'react-icons/io5'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { Link } from '@/lib/router'
import { deleteAccount, DeleteAccountError } from '@/services/authService'

const ERRORS: Record<string, string> = {
  wrong_password: 'deleteAccountWrongPassword',
  subscription_active: 'deleteAccountSubscription',
}

// The settings button and the dialog behind it. Deleting asks for the username to
// be typed, and for the password where the account has one.
export default function DeleteAccount() {
  const { t } = useLanguage()
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!user) return null

  const ready = username.trim().toLowerCase() === user.username.toLowerCase() && (!user.has_password || password !== '')

  const close = () => {
    if (busy) return
    setOpen(false)
    setUsername('')
    setPassword('')
    setError('')
  }

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await deleteAccount(username.trim(), password)
    } catch (err) {
      setError(t((err instanceof DeleteAccountError && ERRORS[err.code]) || 'deleteAccountFailed'))
      setBusy(false)
      return
    }
    // The server has already ended the session; this forgets it here too.
    await logout().catch(() => {})
    window.location.href = '/'
  }

  const input = 'mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-nonsprimary'

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 rounded-xl border border-red-500/30 px-4 py-2.5 text-left text-sm transition-colors hover:bg-red-500/10"
      >
        <IoPersonRemoveOutline className="h-[18px] w-[18px] text-red-500" />
        <span>
          <span className="block font-medium text-red-500">{t('deleteAccount')}</span>
          <span className="text-xs text-[var(--text-muted)]">{t('deleteAccountHint')}</span>
        </span>
      </button>
      {open && (
        <ConfirmModal
          title={t('deleteAccount')}
          confirmText={busy ? t('deleting') : t('deleteAccountConfirm')}
          cancelText={t('cancel')}
          variant="danger"
          busy={busy || !ready}
          onConfirm={() => void submit()}
          onCancel={close}
          message={
            <form onSubmit={submit} className="space-y-4">
              <p>
                {t('deleteAccountWarning')}{' '}
                <Link to="/legal/delete-account" className="text-nonsprimary hover:underline">{t('deleteAccountDetails')}</Link>
              </p>
              <label className="block">
                {t('deleteAccountTypeUsername', { username: user.username })}
                <input className={input} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
              </label>
              {user.has_password && (
                <label className="block">
                  {t('deleteAccountPassword')}
                  <input className={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
                </label>
              )}
              {error && <p role="alert" className="text-red-500">{error}</p>}
              <button type="submit" hidden />
            </form>
          }
        />
      )}
    </>
  )
}
