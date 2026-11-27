import { useEffect, useRef, useState } from 'react'
import {
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  updateProfile,
  type ConfirmationResult,
} from 'firebase/auth'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react'
import { auth, clearPendingOwnerName, googleProvider, setPendingOwnerName } from '../lib/firebase'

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
      return 'Email sudah terdaftar. Silakan masuk dengan akun tersebut.'
    case 'auth/weak-password':
      return 'Kata sandi minimal 6 karakter.'
    case 'auth/invalid-email':
      return 'Format email tidak valid.'
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.'
    case 'auth/unauthorized-domain':
      return 'Domain ini belum diizinkan di Firebase Console (Authentication > Settings > Authorized domains).'
    case 'auth/operation-not-allowed':
      return 'Metode login ini belum diaktifkan di Firebase Console.'
    case 'auth/invalid-phone-number':
      return 'Format nomor HP tidak valid. Gunakan format +628... atau 08...'
    case 'auth/invalid-verification-code':
      return 'Kode OTP salah. Periksa kembali SMS Anda.'
    case 'auth/code-expired':
      return 'Kode OTP sudah kedaluwarsa. Minta kode baru.'
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'
    default:
      return err instanceof Error ? err.message : 'Gagal melakukan autentikasi.'
  }
}

function normalizeIndonesianPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, '')
  if (cleaned.startsWith('+')) return cleaned
  if (cleaned.startsWith('0')) return `+62${cleaned.slice(1)}`
  if (cleaned.startsWith('62')) return `+${cleaned}`
  return `+62${cleaned}`
}

export function AuthScreen() {
  const [authMode, setAuthMode] = useState<'email' | 'phone'>('email')
  const [isRegister, setIsRegister] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [resetEmail, setResetEmail] = useState('')
  const [password, setPassword] = useState('')

  const [phoneInput, setPhoneInput] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null)

  const clearRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear()
      } catch {
        // Ignore clear errors
      }
      recaptchaRef.current = null
    }
  }

  useEffect(() => {
    return () => clearRecaptcha()
  }, [])

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    try {
      if (isRegister) {
        const trimmedName = displayName.trim()
        if (trimmedName) {
          setPendingOwnerName(trimmedName)
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName })
        }
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      }
    } catch (err) {
      clearPendingOwnerName()
      setError(translateAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const openForgotPassword = () => {
    setResetEmail(email.trim())
    setShowForgotPassword(true)
    setError('')
    setNotice('')
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    const targetEmail = resetEmail.trim()
    if (!targetEmail) {
      setError('Masukkan alamat email Anda terlebih dahulu untuk reset sandi.')
      return
    }
    setLoading(true)
    try {
      await sendPasswordResetEmail(auth, targetEmail)
      setEmail(targetEmail)
      setNotice(
        `Tautan atur ulang kata sandi telah dikirim ke ${targetEmail}. Periksa kotak masuk atau folder spam email Anda.`
      )
    } catch (err) {
      clearPendingOwnerName()
      setError(translateAuthError(err, 'reset'))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError('')
    setNotice('')
    setLoading(true)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (err) {
      clearPendingOwnerName()
      setError(translateAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    const normalized = normalizeIndonesianPhone(phoneInput.trim())
    if (normalized.length < 10) {
      setError('Masukkan nomor HP yang valid (contoh: 08123456789).')
      return
    }

    setLoading(true)
    try {
      clearRecaptcha()
      const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
      })
      recaptchaRef.current = verifier
      const result = await signInWithPhoneNumber(auth, normalized, verifier)
      setConfirmation(result)
      setNotice(`Kode OTP dikirim ke ${normalized}.`)
    } catch (err) {
      clearRecaptcha()
      setError(translateAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!confirmation) return
    setError('')
    setLoading(true)
    try {
      await confirmation.confirm(otpCode.trim())
    } catch (err) {
      clearPendingOwnerName()
      setError(translateAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#F5F5F3] flex items-center justify-center p-4">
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
              Masuk untuk mengakses kasir & sinkronisasi cloud
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {showForgotPassword ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(false)
                  setError('')
                  setNotice('')
                }}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Halaman Masuk</span>
              </button>

              <div>
                <h2 className="text-[16px] font-extrabold text-[#111111]">Reset Kata Sandi</h2>
                <p className="text-[12.5px] text-[#787872] mt-1">
                  Masukkan email akun Anda. Kami akan mengirimkan tautan untuk mengatur ulang kata sandi ke email tersebut.
                </p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-3.5">
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Email Pemulihan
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
                  className="w-full py-2.5 px-4 rounded-[11px] bg-[#111111] hover:bg-[#27272A] text-white text-[13.5px] font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <span>{loading ? 'Mengirim Tautan...' : 'Kirim Tautan Reset Sandi'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* Google Sign-In */}
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-[11px] border border-[#E4E4E0] bg-white hover:border-[#111111] hover:bg-[#FAFAF8] text-[13.5px] font-semibold text-[#111111] flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Lanjutkan dengan Google</span>
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-[#EFECE8]" />
                <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#989892]">
                  atau
                </span>
                <div className="flex-1 border-t border-[#EFECE8]" />
              </div>

              {/* Auth Method Switcher (Email vs Phone) */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-[#F2F2EF]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('email')
                    setError('')
                    setNotice('')
                  }}
                  className={`py-1.5 rounded-[7px] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    authMode === 'email'
                      ? 'bg-white text-[#111111] shadow-xs'
                      : 'text-[#64645F] hover:text-[#111111]'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('phone')
                    setError('')
                    setNotice('')
                  }}
                  className={`py-1.5 rounded-[7px] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    authMode === 'phone'
                      ? 'bg-white text-[#111111] shadow-xs'
                      : 'text-[#64645F] hover:text-[#111111]'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  Nomor HP
                </button>
              </div>

              {authMode === 'email' ? (
                <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                  {isRegister && (
                    <div>
                      <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                        Nama Toko / Pemilik
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Contoh: Kopi Senja"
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
                        <button
                          type="button"
                          onClick={openForgotPassword}
                          className="text-[11.5px] font-semibold text-[#D94625] hover:underline cursor-pointer"
                        >
                          Lupa sandi?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-[11px] bg-[#111111] hover:bg-[#27272A] text-white text-[13.5px] font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <span>{isRegister ? 'Daftar & Masuk' : 'Masuk ke Kasir'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsRegister((v) => !v)
                        setError('')
                        setNotice('')
                      }}
                      className="text-[12.5px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer"
                    >
                      {isRegister ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar baru'}
                    </button>
                  </div>
                </form>
              ) : !confirmation ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                      Nomor HP (SMS OTP)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="081234567890"
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13.5px] font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
                      />
                    </div>
                    <p className="text-[11px] text-[#8A8A84] mt-1">
                      Otomatis diformat ke kode negara Indonesia (+62).
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-[11px] bg-[#111111] hover:bg-[#27272A] text-white text-[13.5px] font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <span>Kirim Kode OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                      Kode Verifikasi OTP (6 Digit)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] font-mono text-[18px] font-bold tracking-[0.25em] text-center tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otpCode.length < 6}
                    className="w-full py-2.5 px-4 rounded-[11px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[13.5px] font-bold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    Verifikasi & Masuk
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmation(null)
                      setOtpCode('')
                      setNotice('')
                      clearRecaptcha()
                    }}
                    className="w-full text-center text-[12px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer"
                  >
                    Ganti nomor HP
                  </button>
                </form>
              )}
            </>
          )}

          <div id="recaptcha-container" />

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
