import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import type { StaffRole } from '../types/hotel';
import { BrandLogo } from './BrandLogo';

interface StaffAuthGateProps {
  areaLabel: string;
  targetRole: StaffRole;
  needsSetup: boolean;
  onSetup: (passcode: string) => Promise<string | null>;
  onLogin: (passcode: string, role: StaffRole) => Promise<string | null>;
}

export const StaffAuthGate: React.FC<StaffAuthGateProps> = ({
  areaLabel,
  targetRole,
  needsSetup,
  onSetup,
  onLogin,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forceSignIn, setForceSignIn] = useState(false);

  const showSetup = needsSetup && !forceSignIn;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (showSetup && passcode !== confirmPass) {
      setError('Both passcodes must match.');
      return;
    }
    setLoading(true);
    const err = showSetup ? await onSetup(passcode) : await onLogin(passcode, targetRole);
    setLoading(false);
    if (err) {
      if (showSetup && err.toLowerCase().includes('already')) {
        setForceSignIn(true);
        setConfirmPass('');
      }
      setError(err);
    }
  };

  return (
    <div className="max-w-md mx-auto py-10 px-4">
      <div className="heritage-card rounded-2xl p-7">
        <div className="pb-4 mb-4 border-b border-[#E3D7C3]">
          <BrandLogo variant="dark" subtitle="Private Admin Portal" />
        </div>

        <h2 className="font-display text-3xl font-bold text-[#1D1510]">
          {showSetup ? 'Set Up Admin Passcode' : `${areaLabel} Sign-In`}
        </h2>
        <p className="text-sm text-[#635243] mt-1.5 leading-relaxed">
          {showSetup
            ? 'Create the hotel admin passcode once. It is stored securely as a salted scrypt hash on the server to protect Kitchen, Waiter, and Reception billing.'
            : `Enter your admin passcode to open the ${areaLabel.toLowerCase()} desk.`}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="staff-pass" className="block text-xs font-semibold text-[#3B3026] mb-1.5">
              {showSetup ? 'New Admin Passcode (min 6 characters)' : 'Staff Passcode'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#7D7063] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="staff-pass"
                type="password"
                required
                autoComplete={showSetup ? 'new-password' : 'current-password'}
                minLength={showSetup ? 6 : 1}
                maxLength={64}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[46px] rounded-xl border border-[#D4C9B8] bg-[#FBF9F5] pl-10 pr-4 text-sm focus:outline-none focus:border-[#946B17]"
              />
            </div>
          </div>

          {showSetup && (
            <div>
              <label htmlFor="staff-pass-confirm" className="block text-xs font-semibold text-[#3B3026] mb-1.5">
                Confirm Passcode
              </label>
              <input
                id="staff-pass-confirm"
                type="password"
                required
                autoComplete="new-password"
                minLength={6}
                maxLength={64}
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[46px] rounded-xl border border-[#D4C9B8] bg-[#FBF9F5] px-4 text-sm focus:outline-none focus:border-[#946B17]"
              />
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-[#FDF2F2] border border-[#E5B8B8] px-3 py-2 text-xs text-[#8B1E1E]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl bg-[#1C1714] text-[#F8F5F0] text-sm font-semibold hover:bg-[#332922] transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Verifying…' : showSetup ? 'Claim Admin Access' : `Unlock ${areaLabel}`}
          </button>

          {showSetup && (
            <button
              type="button"
              onClick={() => {
                setForceSignIn(true);
                setConfirmPass('');
                setError(null);
              }}
              className="w-full text-center text-xs font-medium text-[#6B5E52] hover:text-[#1C1714] pt-1 cursor-pointer"
            >
              Already set a passcode? Sign In
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
