import { Check } from 'lucide-react'

interface TactileCheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  description?: string
  disabled?: boolean
  className?: string
}

export function TactileCheckbox({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = '',
}: TactileCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked)
      }}
      className={`inline-flex items-center gap-2.5 text-left select-none group ${
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
      } ${className}`}
    >
      <span
        className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition-all ${
          checked
            ? 'bg-[#111111] border-[#111111] text-white'
            : 'bg-white border-[#C8C8C0] group-hover:border-[#111111]'
        }`}
      >
        {checked && <Check className="w-3 h-3 stroke-[3] text-white" />}
      </span>
      {(label || description) && (
        <span className="min-w-0">
          {label && (
            <span className="block text-[13px] font-semibold text-[#111111] leading-tight">
              {label}
            </span>
          )}
          {description && (
            <span className="block text-[11.5px] text-[#787872] mt-0.5 leading-snug">
              {description}
            </span>
          )}
        </span>
      )}
    </button>
  )
}
