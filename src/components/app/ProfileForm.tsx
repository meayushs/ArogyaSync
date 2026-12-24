import { Camera, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TactileRadio } from "@/components/craft/TactileRadio";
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
  type Diet,
  type ProfileFields,
  type SexChoice,
} from "@/lib/health/profile";
import { newId, useHealth } from "@/lib/health/store";
import { METRICS } from "@/lib/health/zones";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { AuthField } from "./AuthLayout";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";
import { ZoneBadge } from "./ZoneBadge";

const chip =
  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium outline-hidden max-md:h-11 max-md:px-4 transition-colors focus-visible:ring-2 focus-visible:ring-ring";
const chipOn = "border-primary bg-primary text-primary-foreground";
const chipOff = "border-input bg-card text-foreground hover:bg-secondary";

/** Shrinks a chosen picture to a small square so it can be kept with the profile. */
async function squarePicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    192,
    192,
  );
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

const digits = (text: string, max: number) => text.replace(/[^\d.]/g, "").slice(0, max);
const numberOr = (text: string) => (text.trim() === "" ? null : Number(text));

export function ProfileForm() {
  const { account, settings, snapshot, saveProfile, addEntry } = useHealth();
  const imperial = settings.units === "imperial";
  const fileInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(account.name);
  const [age, setAge] = useState(account.age ? String(account.age) : "");
  const [sex, setSex] = useState<SexChoice | "">(account.sex ?? "");
  const [avatar, setAvatar] = useState(account.avatar);
  const startHeight = account.heightCm ? cmToFtIn(account.heightCm) : null;
  const [cm, setCm] = useState(account.heightCm ? String(account.heightCm) : "");
  const [ft, setFt] = useState(startHeight ? String(startHeight.ft) : "");
  const [inch, setInch] = useState(startHeight ? String(startHeight.inch) : "");
  const [weight, setWeight] = useState(
    account.weightKg ? String(imperial ? kgToLb(account.weightKg) : account.weightKg) : "",
  );
  // Until a body field is edited the saved values are kept as they are, so unit rounding never shifts them.
  const [bodyEdited, setBodyEdited] = useState(false);
  const [bloodGroup, setBloodGroup] = useState(account.bloodGroup);
  const [conditions, setConditions] = useState(account.conditions);
  const [medications, setMedications] = useState(account.medications);
  const [allergies, setAllergies] = useState(account.allergies);
  const [diet, setDiet] = useState<Diet | "">(account.diet ?? "");
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "age" | "height" | "weight", string>>
  >({});
  const [busy, setBusy] = useState(false);

  const heightCm = !bodyEdited
    ? account.heightCm
    : imperial
      ? ft.trim() === "" && inch.trim() === ""
        ? null
        : ftInToCm(Number(ft) || 0, Number(inch) || 0)
      : numberOr(cm);
  const typedWeight = numberOr(weight);
  const weightKg = !bodyEdited
    ? account.weightKg
    : typedWeight === null
      ? null
      : imperial
        ? lbToKg(typedWeight)
        : typedWeight;
  const bmi = bmiOf(heightCm, weightKg);
  const body = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setBodyEdited(true);
    set(digits(e.target.value, 5));
  };

  const pickPicture = async (file: File | undefined) => {
    if (!file) return;
    try {
      setAvatar(await squarePicture(file));
    } catch {
      toast.error("That picture could not be read. Try a JPG or PNG.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (name.trim().length < 2) found.name = "Enter your name.";
    const years = numberOr(age);
    if (years !== null && (!Number.isInteger(years) || years < 1 || years > 120))
      found.age = "Enter an age between 1 and 120.";
    if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm < 50 || heightCm > 250))
      found.height = imperial
        ? "Enter a height between 1 ft 8 in and 8 ft 2 in."
        : "Enter a height between 50 and 250 cm.";
    if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < 2 || weightKg > 400))
      found.weight = imperial
        ? "Enter a weight between 5 and 880 lbs."
        : "Enter a weight between 2 and 400 kg.";
    setErrors(found);
    if (Object.keys(found).length) return;

    const fields: ProfileFields = {
      name: name.trim(),
      age: years,
      sex: sex || null,
      heightCm,
      weightKg,
      bloodGroup,
      conditions,
      medications,
      allergies,
      diet: diet || null,
      avatar,
    };
    setBusy(true);
    const ok = await saveProfile(fields);
    setBusy(false);
    if (!ok) {
      toast.error("Your profile could not be saved. Check your connection and try again.");
      return;
    }
    setBodyEdited(false);
    // A new BMI from height and weight is logged as a reading, so Core Vitals and the trends follow it.
    if (bmi !== undefined && snapshot.labs.bmi?.value !== bmi) {
      addEntry({
        id: newId(),
        kind: "vitals",
        at: new Date().toISOString(),
        bmi,
        note: "From profile height and weight",
      });
      toast("Profile saved", { description: `BMI ${bmi} was added to your Core Vitals.` });
    } else toast("Profile saved");
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-5">
      <Card
        title="Photo and basics"
        lead="Age and sex are used to read each value against the right reference range."
      >
        <div className="grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-8">
          <div className="grid justify-items-center gap-3">
            <Avatar
              name={name || account.name}
              src={avatar}
              className="size-28"
              initialsClassName="text-3xl"
            />
            <div className="flex gap-2">
              <button type="button" className={btnQuiet} onClick={() => fileInput.current?.click()}>
                <Camera {...ic} />
                {avatar ? "Change" : "Upload"}
              </button>
              {avatar && (
                <button
                  type="button"
                  aria-label="Remove picture"
                  className={cn(btnQuiet, "w-10 px-0 max-md:w-11")}
                  onClick={() => setAvatar(null)}
                >
                  <Trash2 {...ic} />
                </button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Profile picture"
              className="sr-only"
              onChange={(e) => {
                void pickPicture(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <div className="grid content-start gap-4">
            <AuthField
              id="pf-name"
              label="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoComplete="name"
              error={errors.name}
            />
            <div className="grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <AuthField
                id="pf-age"
                label="Age"
                className="num"
                value={age}
                onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                inputMode="numeric"
                error={errors.age}
              />
              <div className="grid content-start gap-1.5">
                <span className="text-xs text-muted-foreground">Biological sex</span>
                <TactileRadio
                  className="min-h-12"
                  label="Biological sex"
                  value={sex}
                  onChange={setSex}
                  options={[
                    { value: "female", label: "Female" },
                    { value: "male", label: "Male" },
                    { value: "other", label: "Other" },
                  ]}
                />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              HDL and hemoglobin have different ranges for women and men. With Other, both ranges
              are shown beside the value.
            </p>
          </div>
        </div>
      </Card>

      <Card
        title="Body metrics"
        lead="BMI is worked out as you type and added to your Core Vitals when you save."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {imperial ? (
            <div className="grid gap-1.5">
              <div className="grid grid-cols-2 gap-2">
                <AuthField
                  id="pf-ft"
                  label="Height (ft)"
                  className="num"
                  value={ft}
                  onChange={body(setFt)}
                  inputMode="numeric"
                />
                <AuthField
                  id="pf-in"
                  label="(in)"
                  className="num"
                  value={inch}
                  onChange={body(setInch)}
                  inputMode="numeric"
                />
              </div>
              {errors.height && <p className="text-xs text-zone-danger">{errors.height}</p>}
            </div>
          ) : (
            <AuthField
              id="pf-height"
              label="Height (cm)"
              className="num"
              value={cm}
              onChange={body(setCm)}
              inputMode="decimal"
              error={errors.height}
            />
          )}
          <AuthField
            id="pf-weight"
            label={imperial ? "Weight (lbs)" : "Weight (kg)"}
            className="num"
            value={weight}
            onChange={body(setWeight)}
            inputMode="decimal"
            error={errors.weight}
          />
          <div className="grid content-start gap-1.5">
            <span className="text-xs text-muted-foreground">BMI</span>
            <div
              aria-live="polite"
              className="flex h-12 items-center justify-between gap-3 rounded-2xl bg-secondary px-3.5"
            >
              <span className="num text-xl font-semibold">{bmi ?? "–"}</span>
              {bmi !== undefined && <ZoneBadge zone={METRICS.bmi.zone(bmi)} />}
            </div>
          </div>
        </div>
      </Card>

      <Card
        title="Medical context"
        lead="KayaSaiyam AI reads these before it answers, so its guidance fits you."
      >
        <div className="grid gap-7">
          <Group label="Blood group">
            <div role="radiogroup" aria-label="Blood group" className="flex flex-wrap gap-2">
              {BLOOD_GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={bloodGroup === g}
                  onClick={() => setBloodGroup(bloodGroup === g ? null : g)}
                  className={cn(
                    chip,
                    "num min-w-14 justify-center",
                    bloodGroup === g ? chipOn : chipOff,
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
          </Group>

          <Group label="Existing conditions">
            <div className="flex flex-wrap gap-2">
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
                    className={cn(chip, on ? chipOn : chipOff)}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
            <TagInput
              id="pf-condition"
              label="Another condition"
              placeholder="Add another condition"
              max={60}
              values={conditions.filter(
                (c) => !(COMMON_CONDITIONS as readonly string[]).includes(c),
              )}
              onAdd={(v) => setConditions([...conditions, v])}
              onRemove={(v) => setConditions(conditions.filter((x) => x !== v))}
              taken={conditions}
            />
          </Group>

          <div className="grid gap-7 md:grid-cols-2">
            <Group label="Current medications">
              <TagInput
                id="pf-med"
                label="Medication"
                placeholder="e.g. Metformin 500 mg"
                max={80}
                values={medications}
                onAdd={(v) => setMedications([...medications, v])}
                onRemove={(v) => setMedications(medications.filter((x) => x !== v))}
                taken={medications}
              />
            </Group>
            <Group label="Allergies">
              <TagInput
                id="pf-allergy"
                label="Allergy"
                placeholder="e.g. Peanuts, Penicillin"
                max={80}
                values={allergies}
                onAdd={(v) => setAllergies([...allergies, v])}
                onRemove={(v) => setAllergies(allergies.filter((x) => x !== v))}
                taken={allergies}
              />
            </Group>
          </div>

          <Group label="Dietary preference">
            <TactileRadio
              label="Dietary preference"
              value={diet}
              onChange={setDiet}
              options={DIETS.map((d) => ({ value: d, label: DIET_LABEL[d] }))}
            />
          </Group>
        </div>
      </Card>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className={cn(btnPrimary, "h-12 w-full px-8 sm:w-auto")}
        >
          {busy ? "Saving" : "Save profile"}
        </button>
      </div>
    </form>
  );
}

export function Card({
  title,
  lead,
  children,
  className,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("surface p-5 sm:p-7", className)}>
      <h2 className="heading text-xl leading-tight">{title}</h2>
      {lead && (
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">{lead}</p>
      )}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-3">
      <div className="text-sm font-medium">{label}</div>
      {children}
    </div>
  );
}

function TagInput({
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
  /** Everything already chosen, so the same item is not added twice. */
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
              className="inline-flex h-9 items-center gap-1 rounded-full bg-secondary pl-3.5 pr-1 text-[13px] font-medium"
            >
              {v}
              <button
                type="button"
                aria-label={`Remove ${v}`}
                onClick={() => onRemove(v)}
                className="tap relative grid size-7 place-items-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-card hover:text-zone-danger focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input
          id={id}
          aria-label={label}
          className={inputCls}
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
