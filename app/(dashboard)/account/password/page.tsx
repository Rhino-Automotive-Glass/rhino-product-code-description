'use client'

// Password change for signed-in users. Supabase checks the current password
// ("Require current password when changing password" is on in the shared
// project). Inside (dashboard), so it gets the header and requires sign-in.
import { ChangePasswordForm } from '@rhino-automotive-glass/auth-ui'
import { createClient } from '@/app/lib/supabase/client'
import { MIN_PASSWORD_LENGTH } from '@/app/lib/auth/constants'

export default function ChangePasswordPage() {
  const supabase = createClient()

  return (
    <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* The page is Spanish like the form; the app's <html lang> is en. */}
      <div lang="es" className="mx-auto max-w-md space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Cambiar contraseña</h1>
        <div className="card p-6">
          <ChangePasswordForm
            supabase={supabase}
            minLength={MIN_PASSWORD_LENGTH}
            className="max-w-none"
          />
        </div>
      </div>
    </main>
  )
}
