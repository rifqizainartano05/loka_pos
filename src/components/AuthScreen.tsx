import { useState } from 'react'
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Lock,
  Mail,
  Store,
} from 'lucide-react'
import { auth, clearPendingOwnerName, setPendingOwnerName } from '../lib/firebase'

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
const UNSAFE_NAME_RE = /[<>\\{}]/

function evaluatePassword(pw: string) {
  return {
    minLength: pw.length >= 8,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
  }
}

function translateAuthError(err: unknown, context: 'auth' | 'reset' = 'auth'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : ''

  switch (code) {
    case 'auth/user-not-found':
      return context === 'reset'
        ? 'Email tersebut tidak terdaftar.'
        : 'Email atau kata sandi tidak cocok.'
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Email atau kata sandi tidak cocok.'
    case 'auth/missing-email':
      return 'Masukkan alamat email Anda terlebih dahulu.'
    case 'auth/email-already-in-use':
      return 'Email sudah terdaftar. Silakan login dengan akun tersebut.'
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 8 karakter dengan huruf besar, huruf kecil, dan angka.'
    case 'auth/invalid-email':
      return 'Format email tidak valid.'
    case 'auth/operation-not-allowed':
      return 'Metode login email/sandi belum diaktifkan di Firebase Console.'
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'
    default:
      return err instanceof Error ? err.message : 'Gagal melakukan autentikasi.'
  }
}

export function AuthScreen() {
  const [isRegister, setIsRegister] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [storeName, setStoreName] = useState('')
  const [email, setEmail] = useState('')
  const [resetEmail, setResetEmail] = useState('')
  const [password, setPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const pwChecks = evaluatePassword(password)
  const isStrongPassword =
    pwChecks.minLength && pwChecks.hasUpper && pwChecks.hasLower && pwChecks.hasNumber

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError('')
    setNotice('')

    const normalizedEmail = email.trim().toLowerCase()
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError('Format email tidak valid.')
      return
    }

    if (isRegister) {
      const cleanedStoreName = storeName.trim()
      if (cleanedStoreName.length < 2 || cleanedStoreName.length > 80) {
        setError('Nama toko wajib diisi antara 2 sampai 80 karakter.')
        return
      }
      if (UNSAFE_NAME_RE.test(cleanedStoreName)) {
        setError('Nama toko tidak boleh mengandung karakter <, >, {, }, atau \\.')
        return
      }
      if (!isStrongPassword) {
        setError(
          'Kata sandi harus minimal 8 karakter dan mengandung huruf besar, huruf kecil, serta angka.'
        )
        return
      }

      setLoading(true)
      try {
        setPendingOwnerName(cleanedStoreName)
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password)
        await updateProfile(cred.user, { displayName: cleanedStoreName })
      } catch (err) {
        clearPendingOwnerName()
        setError(translateAuthError(err))
      } finally {
        setLoading(false)
      }
      return
    }

    if (!password) {
      setError('Masukkan kata sandi Anda.')
      return
    }

    setLoading(true)
    try {
      await signInWithEmailAndPassword(auth, normalizedEmail, password)
    } catch (err) {
      clearPendingOwnerName()
      setError(translateAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const openForgotPassword = () => {
    setResetEmail(email.trim().toLowerCase())
    setShowForgotPassword(true)
    setError('')
    setNotice('')
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError('')
    setNotice('')
    const targetEmail = resetEmail.trim().toLowerCase()
    if (!EMAIL_RE.test(targetEmail)) {
      setError('Masukkan alamat email yang valid untuk reset kata sandi.')
      return
    }
    setLoading(true)
    try {
      await sendPasswordResetEmail(auth, targetEmail)
      setEmail(targetEmail)
      setNotice(
        `Tautan atur ulang kata sandi telah dikirim ke ${targetEmail}. Periksa kotak masuk atau folder spam Anda.`
      )
    } catch (err) {
      setError(translateAuthError(err, 'reset'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh w-full bg-[#F5F5F3] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] bg-white border border-[#E4E4E0] rounded-[20px] shadow-[0_8px_30px_rgba(0,0,0,0.06)] overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-5 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center gap-3.5">
          <img
            src="/images/loka-logo.jpg"
            alt="Loka POS"
            className="w-11 h-11 rounded-[12px] object-cover border border-[#E4E4E0] bg-white shrink-0"
          />
          <div>
            <h1 className="text-[18px] font-extrabold tracking-[-0.02em] text-[#111111]">
              Loka POS
            </h1>
            <p className="text-[12.5px] text-[#787872]">
              {showForgotPassword
                ? 'Atur ulang kata sandi akun toko Anda'
                : isRegister
                  ? 'Daftar akun toko & sinkronisasi Firestore'
                  : 'Login untuk mengakses kasir toko Anda'}
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {showForgotPassword ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <h2 className="text-[15.5px] font-extrabold text-[#111111]">Reset Kata Sandi</h2>
                <p className="text-[12.5px] text-[#787872] mt-1">
                  Masukkan email akun Anda. Kami akan mengirimkan tautan pemulihan kata sandi ke email tersebut.
                </p>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                  Email Akun
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="nama@toko.com"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-[11px] bg-[#111111] hover:bg-[#27272A] text-white text-[13.5px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-50 transition-colors"
              >
                {loading ? 'Mengirim Tautan...' : 'Kirim Tautan Reset Sandi'}
              </button>

              <div className="text-center pt-1">
                <a
                  href="#login"
                  onClick={(e) => {
                    e.preventDefault()
                    setShowForgotPassword(false)
                    setError('')
                    setNotice('')
                  }}
                  className="text-[12.5px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer"
                >
                  Kembali ke Login
                </a>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {isRegister && (
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Nama Toko
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Contoh: Kopi Nako"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@toko.com"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[12px] font-bold text-[#52524E]">Kata Sandi</label>
                  {!isRegister && (
                    <a
                      href="#reset-password"
                      onClick={(e) => {
                        e.preventDefault()
                        openForgotPassword()
                      }}
                      className="text-[11.5px] font-semibold text-[#D94625] hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </a>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={isRegister ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isRegister ? 'Min. 8 karakter (huruf besar, kecil & angka)' : 'Masukkan kata sandi'
                    }
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>

                {isRegister && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                    {[
                      { ok: pwChecks.minLength, label: 'Minimal 8 karakter' },
                      { ok: pwChecks.hasUpper, label: 'Huruf besar (A-Z)' },
                      { ok: pwChecks.hasLower, label: 'Huruf kecil (a-z)' },
                      { ok: pwChecks.hasNumber, label: 'Angka (0-9)' },
                    ].map((rule) => (
                      <div
                        key={rule.label}
                        className={`flex items-center gap-1.5 ${
                          rule.ok ? 'text-[#0F7B47] font-semibold' : 'text-[#8A8A84]'
                        }`}
                      >
                        <Check className={`w-3 h-3 shrink-0 ${rule.ok ? 'opacity-100' : 'opacity-40'}`} />
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-[11px] bg-[#111111] hover:bg-[#27272A] text-white text-[13.5px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-50 transition-colors"
              >
                {loading ? 'Memproses...' : isRegister ? 'Daftar' : 'Login'}
              </button>

              <div className="text-center pt-1 text-[12.5px] text-[#64645F]">
                {isRegister ? 'Sudah punya akun? ' : 'Belum punya akun? '}
                <a
                  href={isRegister ? '#login' : '#daftar'}
                  onClick={(e) => {
                    e.preventDefault()
                    setIsRegister((v) => !v)
                    setError('')
                    setNotice('')
                  }}
                  className="font-bold text-[#111111] hover:underline cursor-pointer"
                >
                  {isRegister ? 'Login' : 'Daftar'}
                </a>
              </div>
            </form>
          )}

          {error && (
            <div className="p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-[12px] font-medium text-[#DC2626]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-[10px] bg-[#ECFDF3] border border-[#A7F3D0] flex items-start gap-2 text-[12px] font-medium text-[#0F7B47]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
