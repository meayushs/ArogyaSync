import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Camera, Check, LoaderCircle, Plus, ShieldAlert, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { PHOTO_ACCEPT } from "@/lib/health/moderation";
import {
  BLOOD_GROUPS,
  COMMON_CONDITIONS,
  DIETS,
  DIET_LABEL,
  bmiOf,
  cmToFtIn,
  ftInToCm,
  kgToLb,
  lbToKg,
  type ProfileFields,
  type SexChoice,
} from "@/lib/health/profile";
import { newId, useHealth } from "@/lib/health/store";
import { METRICS } from "@/lib/health/zones";
import {
  BLOOD_GROUP_NOTE,
  DIET_NOTE,
  ONBOARDING_STEPS,
  SEX_NOTE,
  clearOnboardingDraft,
  isStepReadyToContinue,
  loadOnboardingDraft,
  onboardingInitialFields,
  saveOnboardingDraft,
  validateOnboardingFields,
} from "@/lib/onboarding";
import { forgetSignedInUser } from "@/lib/session-user";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { BrandLogo } from "./BrandLogo";
import { ZoneBadge } from "./ZoneBadge";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const EASE = [0.22, 1, 0.36, 1] as const;

const tileBase =
  "relative inline-flex min-h-[46px] min-w-0 items-center justify-center gap-2 rounded-2xl border px-3.5 py-2.5 text-sm outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring max-md:gap-1 max-md:px-2";
const tileOff =
  "border-border/85 bg-card font-medium text-foreground hover:border-primary/45 hover:bg-secondary/50";
const tileOn =
  "border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary/30 dark:border-primary dark:bg-primary/15 dark:text-foreground dark:ring-primary/30";

const digits = (text: string, max: number) => text.replace(/[^\d.]/g, "").slice(0, max);
const numberOr = (text: string) => (text.trim() === "" ? null : Number(text));

const SEX_OPTIONS: readonly { value: SexChoice; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

/**
 * Guided single-page sequential profile setup shown ONLY once after brand-new account sign-up.
 * Reuses the exact `.auth-canvas` + `.auth-wave` shell, `<BrandLogo />`, `<ThemeToggle />`,
 * glass/white card surface, and disclaimer footer from the Login / Sign-Up pages.
 */
export function ProfileOnboarding({ onComplete }: { onComplete: () => void }) {
  const reduced = useReducedMotion();
  const { userId, account, settings, saveProfile, savePhoto, removePhoto, saveSettings, addEntry } = useHealth();
  const [initial] = useState(() => {
    const base = onboardingInitialFields(account);
    const saved = loadOnboardingDraft(userId);
    if (!saved) return base;
    return {
      ...base,
      ...(typeof saved.name === "string" ? { name: saved.name } : {}),
      ...(saved.age !== undefined ? { age: saved.age } : {}),
      ...(saved.sex !== undefined ? { sex: saved.sex } : {}),
      ...(saved.heightCm !== undefined ? { heightCm: saved.heightCm } : {}),
      ...(saved.weightKg !== undefined ? { weightKg: saved.weightKg } : {}),
      ...(saved.bloodGroup !== undefined ? { bloodGroup: saved.bloodGroup } : {}),
      ...(Array.isArray(saved.conditions) ? { conditions: saved.conditions } : {}),
      ...(Array.isArray(saved.medications) ? { medications: saved.medications } : {}),
      ...(Array.isArray(saved.allergies) ? { allergies: saved.allergies } : {}),
      ...(saved.diet !== undefined ? { diet: saved.diet } : {}),
    };
  });
  const imperial = settings.units === "imperial";

  const [stepIdx, setStepIdx] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  const [name, setName] = useState(initial.name);
  const [age, setAge] = useState(initial.age ? String(initial.age) : "");
  const [sex, setSex] = useState<SexChoice | "">(initial.sex ?? "");
  const startHeight = initial.heightCm ? cmToFtIn(initial.heightCm) : null;
  const [cm, setCm] = useState(initial.heightCm ? String(initial.heightCm) : "");
  const [ft, setFt] = useState(startHeight ? String(startHeight.ft) : "");
  const [inch, setInch] = useState(startHeight ? String(startHeight.inch) : "");
  const [weight, setWeight] = useState(
    initial.weightKg ? String(imperial ? kgToLb(initial.weightKg) : initial.weightKg) : "",
  );
  const [bodyEdited, setBodyEdited] = useState(false);
  const [bloodGroup, setBloodGroup] = useState(initial.bloodGroup);
  const [conditions, setConditions] = useState(initial.conditions);
  const [medications, setMedications] = useState(initial.medications);
  const [allergies, setAllergies] = useState(initial.allergies);
  const [diet, setDiet] = useState(initial.diet);

  const fileInput = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState<"checking" | "removing" | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);

  const step = ONBOARDING_STEPS[stepIdx]!;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === ONBOARDING_STEPS.length - 1;
  const pct = ((stepIdx + 1) / ONBOARDING_STEPS.length) * 100;

  const heightCm = !bodyEdited
    ? initial.heightCm
    : imperial
      ? ft.trim() === "" && inch.trim() === ""
        ? null
        : ftInToCm(Number(ft) || 0, Number(inch) || 0)
      : numberOr(cm);
  const typedWeight = numberOr(weight);
  const weightKg = !bodyEdited
    ? initial.weightKg
    : typedWeight === null
      ? null
      : imperial
        ? lbToKg(typedWeight)
        : typedWeight;
  const bmi = bmiOf(heightCm, weightKg);

  const currentDraft: ProfileFields = {
    name: name.trim(),
    age: numberOr(age),
    sex: sex || null,
    heightCm,
    weightKg,
    bloodGroup,
    conditions,
    medications,
    allergies,
    diet,
    avatar: account.avatar,
  };

  // Persist mid-onboarding draft locally so refreshes keep entered values without marking complete.
  useEffect(() => {
    saveOnboardingDraft(userId, {
      name: currentDraft.name,
      age: currentDraft.age,
      sex: currentDraft.sex,
      heightCm: currentDraft.heightCm,
      weightKg: currentDraft.weightKg,
      bloodGroup: currentDraft.bloodGroup,
      conditions: currentDraft.conditions,
      medications: currentDraft.medications,
      allergies: currentDraft.allergies,
      diet: currentDraft.diet,
    });
  }, [
    userId,
    currentDraft.name,
    currentDraft.age,
    currentDraft.sex,
    currentDraft.heightCm,
    currentDraft.weightKg,
    currentDraft.bloodGroup,
    currentDraft.conditions,
    currentDraft.medications,
    currentDraft.allergies,
    currentDraft.diet,
  ]);

  // Single source of truth: Continue / Finish setup is strictly disabled until valid selection/value.
  const canContinue = isStepReadyToContinue(step.id, currentDraft);

  const finish = async (skipAvatar = false) => {
    if (saving || photoBusy) return;
    const payload: ProfileFields = skipAvatar ? { ...currentDraft, avatar: account.avatar } : currentDraft;
    const checked = validateOnboardingFields(payload);
    if (!checked.ok) {
      setStepError(checked.message);
      return;
    }
    setSaving(true);
    setStepError(null);
    const ok = await saveProfile(checked.data);
    if (!ok) {
      setSaving(false);
      setStepError("Your profile could not be saved. Check your connection and try again.");
      return;
    }
    // Mark onboarding complete on the Supabase account ONLY after Health Profile saves successfully.
    const { error: authErr } = await supabase.auth.updateUser({
      data: { onboarding_completed: true, full_name: checked.data.name },
    });
    setSaving(false);
    if (authErr) {
      setStepError("Could not finish account setup. Check your connection and try again.");
      return;
    }
    forgetSignedInUser();
    clearOnboardingDraft(userId);
    if (bmi !== undefined) {
      addEntry({
        id: newId(),
        kind: "vitals",
        at: new Date().toISOString(),
        bmi,
        note: "From profile height and weight",
      });
    }
    toast("Profile setup complete");
    onComplete();
  };

  const goNext = (skip = false) => {
    if (!skip && !canContinue) return;
    setStepError(null);
    if (isLast) {
      void finish(skip);
      return;
    }
    setDir(1);
    setStepIdx((i) => Math.min(ONBOARDING_STEPS.length - 1, i + 1));
  };

  const goBack = () => {
    if (isFirst || saving) return;
    setStepError(null);
    setDir(-1);
    setStepIdx((i) => Math.max(0, i - 1));
  };

  const handleUnitSwitch = (nextUnit: "metric" | "imperial") => {
    if (nextUnit === settings.units) return;
    if (nextUnit === "imperial") {
      if (heightCm !== null) {
        const f = cmToFtIn(heightCm);
        setFt(String(f.ft));
        setInch(String(f.inch));
      }
      if (weightKg !== null) setWeight(String(kgToLb(weightKg)));
    } else {
      if (heightCm !== null) setCm(String(heightCm));
      if (weightKg !== null) setWeight(String(weightKg));
    }
    saveSettings({ ...settings, units: nextUnit });
  };

  const pickPicture = async (file: File | undefined) => {
    if (!file || photoBusy) return;
    setPhotoProblem(null);
    setPhotoBusy("checking");
    try {
      const { preparePhoto, UploadError } = await import("@/lib/health/attachment");
      let upload;
      try {
        upload = await preparePhoto(file);
      } catch (error) {
        setPhotoProblem(
          error instanceof UploadError
            ? error.message
            : "That picture could not be read. Try a JPG, PNG or WebP image.",
        );
        return;
      }
      const res = await savePhoto(upload);
      if (res.ok) toast("Profile photo updated");
      else setPhotoProblem(res.message);
    } finally {
      setPhotoBusy(null);
    }
  };

  const dropPicture = async () => {
    if (photoBusy) return;
    setPhotoProblem(null);
    setPhotoBusy("removing");
    const ok = await removePhoto();
    setPhotoBusy(null);
    if (!ok) toast.error("The photo could not be removed. Check your connection and try again.");
  };

  return (
    <div className="auth-canvas relative isolate flex min-h-dvh w-full flex-col justify-center overflow-x-clip">
      <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
      <header data-shell className="relative mx-auto flex w-full max-w-7xl items-center px-5 py-4 pr-16 sm:px-10 sm:py-6 sm:pr-20 lg:px-16 lg:py-3">
        <span className="inline-flex min-h-11 items-center rounded-xl">
          <BrandLogo />
        </span>
      </header>
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <main className="relative mx-auto flex w-full max-w-[620px] flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        <motion.section
          aria-label="Profile setup"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.34, ease: EASE }}
          className="auth-form flex min-h-[430px] min-w-0 flex-col rounded-2xl border p-7 max-md:border-transparent max-md:p-6 dark:max-md:border-white/[0.05] sm:min-h-[470px] sm:p-10"
        >
          {/* Slim progress bar + quiet step counter */}
          <div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-brand font-medium text-muted-foreground">
                Setting up your profile
              </span>
              <span className="num font-semibold text-foreground">
                Step {stepIdx + 1} of {ONBOARDING_STEPS.length}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={ONBOARDING_STEPS.length}
              aria-valuenow={stepIdx + 1}
              aria-label="Profile setup progress"
              className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>
          </div>

          {/* Single-step content anchored above the steady footer */}
          <form
            noValidate
            className="mt-7 flex flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canContinue) return;
              goNext(false);
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step.id}
                initial={reduced ? { opacity: 1 } : { opacity: 0, x: dir * 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -dir * 12 }}
                transition={reduced ? { duration: 0 } : { duration: 0.26, ease: EASE }}
                className="flex flex-1 flex-col"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h1 className="font-brand text-2xl font-semibold leading-tight tracking-tight sm:text-[1.65rem]">
                    {step.title}
                  </h1>
                  {!step.optional && (
                    <span className="shrink-0 text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                      Required
                    </span>
                  )}
                </div>
                <p className="mt-2.5 font-brand text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>

                <div className="mt-6">
                  {step.id === "name" && (
                    <input
                      id="ob-name"
                      aria-label="Full name"
                      autoFocus
                      className={cn(inputCls, "h-12 text-base")}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Enter your full name"
                    />
                  )}

                  {step.id === "age" && (
                    <input
                      id="ob-age"
                      aria-label="Age"
                      autoFocus
                      inputMode="numeric"
                      className={cn(inputCls, "num h-12 max-w-48 text-base")}
                      value={age}
                      onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                      placeholder="e.g. 42"
                    />
                  )}

                  {step.id === "sex" && (
                    <div className="grid gap-3">
                      <div role="radiogroup" aria-label="Biological sex" className="grid grid-cols-3 gap-2.5">
                        {SEX_OPTIONS.map((opt) => {
                          const on = sex === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setSex(opt.value)}
                              className={cn(tileBase, on ? tileOn : tileOff)}
                            >
                              <span>{opt.label}</span>
                              {on && <Check size={14} strokeWidth={2.5} className="shrink-0 text-primary" />}
                            </button>
                          );
                        })}
                      </div>
                      <ContextNote text={sex ? SEX_NOTE[sex] : null} />
                    </div>
                  )}

                  {step.id === "body" && (
                    <div className="grid gap-4">
                      <TactileRadio
                        label="Measurement units"
                        value={settings.units}
                        onChange={handleUnitSwitch}
                        options={[
                          { value: "metric", label: "Metric (cm / kg)" },
                          { value: "imperial", label: "Imperial (ft / lbs)" },
                        ]}
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        {imperial ? (
                          <div className="grid grid-cols-2 gap-2">
                            <label className="grid gap-1 text-xs font-medium">
                              Height (ft)
                              <input
                                inputMode="numeric"
                                className={cn(inputCls, "num h-11")}
                                value={ft}
                                onChange={(e) => {
                                  setBodyEdited(true);
                                  setFt(digits(e.target.value, 2));
                                }}
                                placeholder="5"
                              />
                            </label>
                            <label className="grid gap-1 text-xs font-medium">
                              (in)
                              <input
                                inputMode="numeric"
                                className={cn(inputCls, "num h-11")}
                                value={inch}
                                onChange={(e) => {
                                  setBodyEdited(true);
                                  setInch(digits(e.target.value, 2));
                                }}
                                placeholder="7"
                              />
                            </label>
                          </div>
                        ) : (
                          <label className="grid gap-1 text-xs font-medium">
                            Height (cm)
                            <input
                              inputMode="decimal"
                              className={cn(inputCls, "num h-11")}
                              value={cm}
                              onChange={(e) => {
                                setBodyEdited(true);
                                setCm(digits(e.target.value, 5));
                              }}
                              placeholder="170"
                            />
                          </label>
                        )}
                        <label className="grid gap-1 text-xs font-medium">
                          {imperial ? "Weight (lbs)" : "Weight (kg)"}
                          <input
                            inputMode="decimal"
                            className={cn(inputCls, "num h-11")}
                            value={weight}
                            onChange={(e) => {
                              setBodyEdited(true);
                              setWeight(digits(e.target.value, 5));
                            }}
                            placeholder={imperial ? "154" : "70"}
                          />
                        </label>
                      </div>
                      <div className="flex h-12 items-center justify-between gap-3 rounded-2xl bg-secondary px-4">
                        <span className="text-xs text-muted-foreground">Calculated BMI</span>
                        <div className="flex items-center gap-2.5">
                          <span className="num text-lg font-semibold">{bmi ?? "–"}</span>
                          {bmi !== undefined && <ZoneBadge zone={METRICS.bmi.zone(bmi)} />}
                        </div>
                      </div>
                    </div>
                  )}

                  {step.id === "bloodGroup" && (
                    <div className="grid gap-3">
                      {/* Clean symmetrical 4x2 grid on both desktop and mobile (375px), zero orphan tiles */}
                      <div role="radiogroup" aria-label="Blood group" className="grid grid-cols-4 gap-2.5">
                        {BLOOD_GROUPS.map((g) => {
                          const on = bloodGroup === g;
                          return (
                            <button
                              key={g}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setBloodGroup(on ? null : g)}
                              className={cn(tileBase, "num", on ? tileOn : tileOff)}
                            >
                              <span>{g}</span>
                              {on && (
                                <Check
                                  size={13}
                                  strokeWidth={2.75}
                                  className="shrink-0 text-primary max-[460px]:hidden"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <ContextNote text={bloodGroup ? BLOOD_GROUP_NOTE[bloodGroup] ?? null : null} />
                    </div>
                  )}

                  {step.id === "conditions" && (
                    <div className="grid gap-3">
                      {/* Symmetrical 2x4 grid (8 common conditions), zero orphans */}
                      <div className="grid grid-cols-2 gap-2.5">
                        {COMMON_CONDITIONS.map((c) => {
                          const on = conditions.includes(c);
                          return (
                            <button
                              key={c}
                              type="button"
                              aria-pressed={on}
                              onClick={() =>
                                setConditions(on ? conditions.filter((x) => x !== c) : [...conditions, c])
                              }
                              className={cn(tileBase, "justify-between px-3 text-left text-[13px]", on ? tileOn : tileOff)}
                            >
                              <span className="min-w-0 break-words leading-snug">{c}</span>
                              {on && <Check aria-hidden size={14} strokeWidth={2.5} className="shrink-0 text-primary" />}
                            </button>
                          );
                        })}
                      </div>
                      <OnboardingTagInput
                        id="ob-condition"
                        label="Another condition"
                        placeholder="Add another condition"
                        max={60}
                        values={conditions.filter(
                          (c) => !(COMMON_CONDITIONS as readonly string[]).includes(c),
                        )}
                        taken={conditions}
                        onAdd={(v) => setConditions([...conditions, v])}
                        onRemove={(v) => setConditions(conditions.filter((x) => x !== v))}
                      />
                    </div>
                  )}

                  {step.id === "medications" && (
                    <OnboardingTagInput
                      id="ob-med"
                      label="Medication"
                      placeholder="e.g. Metformin 500 mg"
                      max={80}
                      values={medications}
                      taken={medications}
                      onAdd={(v) => setMedications([...medications, v])}
                      onRemove={(v) => setMedications(medications.filter((x) => x !== v))}
                    />
                  )}

                  {step.id === "allergies" && (
                    <OnboardingTagInput
                      id="ob-allergy"
                      label="Allergy"
                      placeholder="e.g. Peanuts, Penicillin"
                      max={80}
                      values={allergies}
                      taken={allergies}
                      onAdd={(v) => setAllergies([...allergies, v])}
                      onRemove={(v) => setAllergies(allergies.filter((x) => x !== v))}
                    />
                  )}

                  {step.id === "diet" && (
                    <div className="grid gap-3">
                      {/* Full-width stacked choice cards — zero dangling orphan item for 5 options */}
                      <div role="radiogroup" aria-label="Dietary preference" className="grid grid-cols-1 gap-2">
                        {DIETS.map((d) => {
                          const on = diet === d;
                          return (
                            <button
                              key={d}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setDiet(d)}
                              className={cn(tileBase, "justify-between px-4 text-left", on ? tileOn : tileOff)}
                            >
                              <span>{DIET_LABEL[d]}</span>
                              {on && <Check size={15} strokeWidth={2.5} className="shrink-0 text-primary" />}
                            </button>
                          );
                        })}
                      </div>
                      <ContextNote text={diet ? DIET_NOTE[diet] : null} />
                    </div>
                  )}

                  {step.id === "avatar" && (
                    <div className="grid justify-items-center gap-4 py-2">
                      <div className="relative">
                        <Avatar
                          name={name || account.name}
                          src={account.avatar}
                          className="size-24"
                          initialsClassName="text-2xl"
                        />
                        {photoBusy === "checking" && (
                          <span
                            aria-hidden
                            className="absolute inset-0 grid place-items-center rounded-full bg-card/75 text-foreground"
                          >
                            <LoaderCircle size={20} strokeWidth={1.5} className="animate-spin motion-reduce:animate-none" />
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={btnQuiet}
                          disabled={photoBusy !== null}
                          onClick={() => fileInput.current?.click()}
                        >
                          {photoBusy === "checking" ? (
                            <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Camera {...ic} />
                          )}
                          {photoBusy === "checking"
                            ? "Checking photo..."
                            : account.avatar
                              ? "Change photo"
                              : "Upload photo"}
                        </button>
                        {account.avatar && (
                          <button
                            type="button"
                            aria-label="Remove picture"
                            disabled={photoBusy !== null}
                            className={cn(btnQuiet, "w-10 px-0 max-md:w-11")}
                            onClick={() => void dropPicture()}
                          >
                            <Trash2 {...ic} />
                          </button>
                        )}
                      </div>
                      {photoProblem && (
                        <div role="alert" className="flex items-start gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint px-3 py-2 text-xs leading-relaxed text-foreground">
                          <ShieldAlert aria-hidden size={15} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zone-danger" />
                          <span className="min-w-0 flex-1">{photoProblem}</span>
                          <button
                            type="button"
                            aria-label="Dismiss photo message"
                            onClick={() => setPhotoProblem(null)}
                            className="tap relative -mr-1 grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X aria-hidden size={13} strokeWidth={1.75} />
                          </button>
                        </div>
                      )}
                      <input
                        ref={fileInput}
                        type="file"
                        accept={PHOTO_ACCEPT}
                        aria-label="Profile picture"
                        className="sr-only"
                        onChange={(e) => {
                          void pickPicture(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </div>
                  )}
                </div>

                {stepError && (
                  <p role="alert" className="mt-3 text-xs font-medium text-zone-danger">
                    {stepError}
                  </p>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Footer navigation anchored steadily at the bottom */}
            <div className="mt-auto flex items-center justify-between gap-3 border-t pt-5 max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-2.5">
              <div>
                {!isFirst ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={goBack}
                    className={cn(btnQuiet, "h-11 px-4 max-sm:px-3")}
                  >
                    <ArrowLeft {...ic} />
                    Back
                  </button>
                ) : (
                  <span />
                )}
              </div>
              <div className="flex items-center gap-2 max-sm:ml-auto max-sm:flex-wrap max-sm:justify-end">
                {step.optional && (
                  <button
                    type="button"
                    disabled={saving || photoBusy !== null}
                    onClick={() => goNext(true)}
                    className="inline-flex h-11 items-center rounded-full px-3 text-sm font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 max-sm:px-2.5"
                  >
                    {isLast ? "Skip & finish" : "Skip"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!canContinue || saving || photoBusy !== null}
                  className={cn(btnPrimary, "h-11 px-5 max-sm:px-4")}
                >
                  {saving && <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />}
                  {saving ? "Saving" : isLast ? "Finish setup" : "Continue"}
                  {!saving && !isLast && <ArrowRight {...ic} />}
                </button>
              </div>
            </div>
          </form>
        </motion.section>
      </main>

      <p className="mx-auto w-full max-w-7xl px-5 pb-4 pt-3 text-xs leading-relaxed text-auth-soft sm:px-10 lg:px-16 lg:py-2">
        Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports
        conversations with your doctor and does not diagnose.
      </p>
    </div>
  );
}

/** Reserved fixed-height slot so dynamic 1-line contextual notes fade in with zero layout shift. */
function ContextNote({ text }: { text: string | null }) {
  const reduced = useReducedMotion();
  return (
    <div className="min-h-[2.75rem] flex items-start">
      <AnimatePresence mode="wait" initial={false}>
        {text && (
          <motion.p
            key={text}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -2 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: EASE }}
            className="w-full rounded-xl border border-primary/20 bg-secondary/70 px-3.5 py-2 text-xs leading-relaxed text-foreground dark:bg-secondary/50"
          >
            {text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function OnboardingTagInput({
  id,
  label,
  placeholder,
  max,
  values,
  taken,
  onAdd,
  onRemove,
}: {
  id: string;
  label: string;
  placeholder: string;
  max: number;
  values: string[];
  taken: string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const value = text.trim().replace(/,+$/, "").trim();
    if (value && !taken.some((t) => t.toLowerCase() === value.toLowerCase())) onAdd(value);
    setText("");
  };
  return (
    <div className="grid gap-2.5">
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li
              key={v}
              className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-full bg-secondary py-1 pl-3.5 pr-1 text-[13px] font-medium"
            >
              <span className="min-w-0 break-words">{v}</span>
              <button
                type="button"
                aria-label={`Remove ${v}`}
                onClick={() => onRemove(v)}
                className="tap relative grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-card hover:text-zone-danger focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden size={14} strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input
          id={id}
          aria-label={label}
          className={cn(inputCls, "h-11")}
          value={text}
          maxLength={max}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          aria-label={`Add ${label.toLowerCase()}`}
          disabled={!text.trim()}
          onClick={add}
          className={cn(btnQuiet, "h-11 w-11 px-0")}
        >
          <Plus {...ic} />
        </button>
      </div>
    </div>
  );
}
