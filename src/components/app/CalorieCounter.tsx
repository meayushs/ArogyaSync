import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { TactileRadio } from "@/components/craft/TactileRadio";
import {
  deleteCalorieLog,
  editCalorieLog,
  getCalorieLogs,
  saveCalorieLog,
  scanFoodPhoto,
  searchGlobalFood,
} from "@/lib/calories.functions";
import {
  CALORIE_DISCLAIMER,
  CATEGORY_LABEL,
  GAP_STATUS_LABEL,
  MEAL_LABEL,
  MEAL_TYPES,
  NUTRIENT_META,
  ZERO_NUTRIENTS,
  analyzeDietGaps,
  nutrientsForFood,
  rdaFor,
  rollingAverageNutrients,
  scaleNutrients,
  searchFoods,
  sumNutrients,
  summarizeByMeal,
  type CalorieItem,
  type CalorieLog,
  type FoodItem,
  type GapStatus,
  type MealType,
  type Nutrients,
} from "@/lib/health/calories";
import { FAILURE_TEXT } from "@/lib/health/kaya";
import { localDate } from "@/lib/health/medications";
import { IMAGE_TYPES, fileProblem } from "@/lib/health/moderation";
import { newId, useHealth } from "@/lib/health/store";
import type { Sex } from "@/lib/health/types";
import type { RecordCursor } from "@/lib/production";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const QUICK_QTY = [0.5, 1, 1.5, 2] as const;
const FOOD_ACCEPT = IMAGE_TYPES.join(",");

type InputMode = "manual" | "photo";
type SummaryWindow = "daily" | "week";
type CaloriePage = { logs: CalorieLog[]; nextCursor: RecordCursor | null };

const GAP_BADGE: Record<GapStatus, string> = {
  adequate: "bg-zone-normal-tint text-zone-normal",
  low: "bg-zone-borderline-tint text-zone-borderline",
  risk: "bg-zone-danger-tint text-zone-danger",
};

const GAP_BAR: Record<GapStatus, string> = {
  adequate: "bg-zone-normal",
  low: "bg-zone-borderline",
  risk: "bg-zone-danger",
};

function fmtNum(val: number, decimals = 1) {
  return Number.isInteger(val) ? String(val) : val.toFixed(decimals).replace(/\.0$/, "");
}

function ProgressRow({
  label,
  value,
  target,
  unit,
  barClass = "bg-primary",
}: {
  label: string;
  value: number;
  target: number;
  unit: string;
  barClass?: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="num text-muted-foreground">
          <span className="font-semibold text-foreground">{fmtNum(value)}</span> / {fmtNum(target)} {unit} ({target > 0 ? Math.round((value / target) * 100) : 0}%)
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary">
        <div className={cn("h-full rounded-full transition-all", barClass)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function EditableItemsForm({
  items,
  onChange,
  mealType,
  onMealType,
  date,
  onDate,
  note,
  onNote,
  source,
  busy,
  submitLabel,
  onSubmit,
}: {
  items: CalorieItem[];
  onChange: (next: CalorieItem[]) => void;
  mealType: MealType;
  onMealType: (m: MealType) => void;
  date: string;
  onDate: (d: string) => void;
  note: string;
  onNote: (n: string) => void;
  source: "manual" | "photo_ai";
  busy: boolean;
  submitLabel: string;
  onSubmit: () => void;
}) {
  const total = useMemo(() => sumNutrients(items), [items]);
  const updateItem = (idx: number, patch: Partial<CalorieItem>) =>
    onChange(items.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  const updateNutrient = (idx: number, key: keyof Nutrients, raw: string) => {
    const val = Math.max(0, Number(raw) || 0);
    onChange(
      items.map((item, i) =>
        i === idx ? { ...item, nutrients: { ...item.nutrients, [key]: val } } : item,
      ),
    );
  };
  const scaleItemQty = (idx: number, newQty: number) => {
    const current = items[idx];
    if (!current || !Number.isFinite(newQty) || newQty <= 0) return;
    const ratio = newQty / Math.max(0.01, current.quantity);
    onChange(
      items.map((item, i) =>
        i === idx
          ? {
              ...item,
              quantity: newQty,
              ...(item.grams !== undefined ? { grams: Math.round(item.grams * ratio) } : {}),
              nutrients: scaleNutrients(item.nutrients, ratio),
            }
          : item,
      ),
    );
  };

  return (
    <div className="grid gap-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div>
          <h3 className="text-sm font-semibold">
            {source === "photo_ai" ? "Review detected meal before saving" : "Review meal before saving"}
          </h3>
          <p className="text-xs text-muted-foreground">
            Adjust items, quantities, or nutrition values. Nothing is saved automatically.
          </p>
        </div>
        <span className="num rounded-full bg-secondary px-3 py-1 text-xs font-semibold">
          {Math.round(total.calories)} kcal · {fmtNum(total.protein)} g protein
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Meal
          <select
            className={cn(inputCls, "max-md:h-11")}
            value={mealType}
            onChange={(e) => onMealType(e.target.value as MealType)}
          >
            {MEAL_TYPES.map((m) => (
              <option key={m} value={m}>
                {MEAL_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Date
          <input
            type="date"
            max={localDate()}
            className={cn(inputCls, "max-md:h-11")}
            value={date}
            onChange={(e) => onDate(e.target.value)}
          />
        </label>
      </div>

      <ul className="grid gap-3">
        {items.map((item, idx) => (
          <li key={`${item.foodId ?? "ai"}-${idx}`} className="grid gap-3 rounded-xl border bg-secondary/35 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid flex-1 gap-2 sm:grid-cols-[minmax(0,2fr)_5.5rem_minmax(0,1fr)]">
                <label className="grid gap-1 text-[11px] text-muted-foreground">
                  Food item
                  <input
                    className={cn(inputCls, "h-9 bg-card text-sm max-md:h-11")}
                    value={item.name}
                    maxLength={120}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-[11px] text-muted-foreground">
                  Qty
                  <input
                    type="number"
                    min="0.1"
                    max="1000"
                    step="0.1"
                    inputMode="decimal"
                    className={cn(inputCls, "num h-9 bg-card text-sm max-md:h-11")}
                    value={item.quantity}
                    onChange={(e) => {
                      const nextQty = Number(e.target.value);
                      if (nextQty > 0) scaleItemQty(idx, nextQty);
                    }}
                  />
                </label>
                <label className="grid gap-1 text-[11px] text-muted-foreground">
                  Unit
                  <input
                    className={cn(inputCls, "h-9 bg-card text-sm max-md:h-11")}
                    value={item.unit}
                    maxLength={40}
                    onChange={(e) => updateItem(idx, { unit: e.target.value })}
                  />
                </label>
              </div>
              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="tap mt-4 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-zone-danger max-md:size-11"
              >
                <Trash2 size={15} strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(["calories", "protein", "carbs", "fat", "fiber"] as const).map((k) => (
                <label key={k} className="grid gap-0.5 text-[11px] text-muted-foreground">
                  <span>
                    {NUTRIENT_META[k].short} ({NUTRIENT_META[k].unit})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step={k === "calories" ? "1" : "0.1"}
                    inputMode="decimal"
                    className={cn(inputCls, "num h-8 bg-card text-xs max-md:h-11 max-md:text-sm")}
                    value={item.nutrients[k]}
                    onChange={(e) => updateNutrient(idx, k, e.target.value)}
                  />
                </label>
              ))}
            </div>

            <details className="text-xs">
              <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                Edit micronutrients (Iron, Calcium, Vit D, B12, Vit C, Zinc)
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6">
                {(["iron", "calcium", "vitaminD", "vitaminB12", "vitaminC", "zinc"] as const).map((k) => (
                  <label key={k} className="grid gap-0.5 text-[11px] text-muted-foreground">
                    <span>
                      {NUTRIENT_META[k].short} ({NUTRIENT_META[k].unit})
                    </span>
                    <input
                      type="number"
                      min="0"
                      step={k === "vitaminB12" ? "0.01" : "0.1"}
                      inputMode="decimal"
                      className={cn(inputCls, "num h-8 bg-card text-xs max-md:h-11 max-md:text-sm")}
                      value={item.nutrients[k]}
                      onChange={(e) => updateNutrient(idx, k, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </details>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className={cn(btnQuiet, "max-md:h-11")}
          onClick={() =>
            onChange([
              ...items,
              { name: "Custom food item", quantity: 1, unit: "1 serving", nutrients: { ...ZERO_NUTRIENTS } },
            ])
          }
        >
          <Plus {...ic} />
          Add blank item
        </button>
        <input
          className={cn(inputCls, "h-10 min-w-0 flex-1 max-sm:w-full max-sm:flex-none sm:max-w-xs max-md:h-11")}
          placeholder="Optional note (e.g. less oil, homemade)"
          maxLength={240}
          value={note}
          onChange={(e) => onNote(e.target.value)}
        />
      </div>

      <div className="flex justify-end border-t pt-3">
        <button
          type="button"
          className={cn(btnPrimary, "max-sm:w-full max-md:h-11")}
          disabled={busy || items.length === 0 || items.some((i) => !i.name.trim())}
          onClick={onSubmit}
        >
          {busy && <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />}
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

/** Calorie Counter, Nutrient Breakdown & Diet Gap Analyzer integrated into ArogyaSync. */
export function CalorieCounter() {
  const { profile, account, userId } = useHealth();
  const queryClient = useQueryClient();
  const sex: Sex | "other" | null = account.sex ?? profile.sex ?? null;
  const diet = account.diet ?? null;
  const today = localDate();

  const fetchLogs = useServerFn(getCalorieLogs);
  const saveLog = useServerFn(saveCalorieLog);
  const updateLog = useServerFn(editCalorieLog);
  const removeLog = useServerFn(deleteCalorieLog);
  const scanFood = useServerFn(scanFoodPhoto);
  const lookupGlobal = useServerFn(searchGlobalFood);

  const queryKey = useMemo(() => ["calorie-logs", userId] as const, [userId]);
  const logsQuery = useQuery({
    queryKey,
    queryFn: async (): Promise<CaloriePage> => {
      const res = await fetchLogs({ data: {} });
      if (!res.ok) throw new Error(res.reason);
      return { logs: res.logs, nextCursor: res.nextCursor };
    },
    staleTime: 30_000,
  });

  const logs = logsQuery.data?.logs ?? [];
  const nextCursor = logsQuery.data?.nextCursor ?? null;
  const [loadingMore, setLoadingMore] = useState(false);

  // Dual logging state
  const [inputMode, setInputMode] = useState<InputMode>("manual");
  const [selectedDate, setSelectedDate] = useState(today);
  const [summaryWindow, setSummaryWindow] = useState<SummaryWindow>("daily");
  const [historyMealFilter, setHistoryMealFilter] = useState<"all" | MealType>("all");

  // Manual entry state
  const [foodQuery, setFoodQuery] = useState("");
  const [matchDietOnly, setMatchDietOnly] = useState(false);
  const [pickedFood, setPickedFood] = useState<FoodItem | null>(null);
  const [amountMode, setAmountMode] = useState<"servings" | "grams">("servings");
  const [amount, setAmount] = useState<number>(1);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Pre-save review state (never auto-saved)
  const [draftItems, setDraftItems] = useState<CalorieItem[]>([]);
  const [draftMeal, setDraftMeal] = useState<MealType>("lunch");
  const [draftDate, setDraftDate] = useState(today);
  const [draftNote, setDraftNote] = useState("");
  const [draftSource, setDraftSource] = useState<"manual" | "photo_ai">("manual");
  const [saving, setSaving] = useState(false);

  // Photo AI state
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dropdownOpen]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  // Edit modal state
  const [editing, setEditing] = useState<CalorieLog | null>(null);
  const [editItems, setEditItems] = useState<CalorieItem[]>([]);
  const [editMeal, setEditMeal] = useState<MealType>("lunch");
  const [editDate, setEditDate] = useState(today);
  const [editNote, setEditNote] = useState("");
  const [editBusy, setEditBusy] = useState(false);

  const runGlobalLookup = async () => {
    const q = foodQuery.trim();
    if (q.length < 2 || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await lookupGlobal({ data: { query: q } });
      if (!res.ok) {
        setLookupError(`${FAILURE_TEXT[res.reason]}${res.detail ? ` ${res.detail}` : ""}`);
        return;
      }
      const d = res.item;
      const tempFood: FoodItem = {
        id: `global_${crypto.randomUUID().slice(0, 8)}`,
        name: d.name,
        aliases: [],
        category: "global_fast",
        servingLabel: d.portion,
        servingGrams: Math.max(1, Math.round(d.grams ?? 100)),
        diet: ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"],
        nutrients: {
          calories: d.calories,
          protein: d.protein,
          carbs: d.carbs,
          fat: d.fat,
          fiber: d.fiber,
          iron: d.iron,
          calcium: d.calcium,
          vitaminD: d.vitaminD,
          vitaminB12: d.vitaminB12,
          vitaminC: d.vitaminC,
          zinc: d.zinc,
        },
      };
      setPickedFood(tempFood);
      setFoodQuery(tempFood.name);
      setAmountMode("servings");
      setAmount(1);
      setDropdownOpen(false);
      toast.success(`Found ${tempFood.name} — review serving and nutrients before adding.`);
    } catch (error) {
      setLookupError(error instanceof Error ? error.message : "Could not look up that food.");
    } finally {
      setLookingUp(false);
    }
  };

  const foodOptions = useMemo(
    () => searchFoods(foodQuery, matchDietOnly ? diet : null).slice(0, 40),
    [foodQuery, matchDietOnly, diet],
  );

  const previewNutrients = useMemo(() => {
    if (!pickedFood) return null;
    return nutrientsForFood(pickedFood, amountMode, amount);
  }, [pickedFood, amountMode, amount]);

  const daySummary = useMemo(() => summarizeByMeal(logs, selectedDate), [logs, selectedDate]);
  const weekSummary = useMemo(() => rollingAverageNutrients(logs, selectedDate, 7), [logs, selectedDate]);
  const activeTotals = summaryWindow === "daily" ? daySummary.totals : weekSummary.average;
  const rda = useMemo(() => rdaFor(sex), [sex]);
  const gaps = useMemo(() => analyzeDietGaps(activeTotals, sex, diet), [activeTotals, sex, diet]);

  const filteredHistory = useMemo(
    () => (historyMealFilter === "all" ? logs : logs.filter((l) => l.mealType === historyMealFilter)),
    [logs, historyMealFilter],
  );

  const addManualFoodToReview = () => {
    if (!pickedFood || !previewNutrients || amount <= 0) return;
    const item: CalorieItem = {
      foodId: pickedFood.id,
      name: pickedFood.name,
      quantity: amountMode === "servings" ? amount : Math.round((amount / Math.max(1, pickedFood.servingGrams)) * 100) / 100,
      unit: amountMode === "grams" ? `${amount} g` : pickedFood.servingLabel,
      grams: amountMode === "grams" ? amount : Math.round(pickedFood.servingGrams * amount),
      nutrients: previewNutrients,
    };
    setDraftSource("manual");
    setDraftItems((list) => [...list, item]);
    setPickedFood(null);
    setFoodQuery("");
    setAmount(1);
    setAmountMode("servings");
    setDropdownOpen(false);
    toast.success(`Added ${item.name} to review`);
  };

  const handlePhotoPick = async (file: File | undefined) => {
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) {
      setScanError(problem);
      return;
    }
    if (!IMAGE_TYPES.includes(file.type as (typeof IMAGE_TYPES)[number])) {
      setScanError("Choose a JPG, PNG, or WebP food photo.");
      return;
    }
    setScanError(null);
    setScanSummary(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    setScanning(true);
    try {
      const { prepareUpload, UploadError } = await import("@/lib/health/attachment");
      const upload = await prepareUpload(file).catch((e: unknown) => {
        throw e instanceof UploadError ? e : new Error("Could not prepare that photo.");
      });
      const res = await scanFood({ data: { upload } });
      if (!res.ok) {
        if (res.refused) setScanError(res.message);
        else setScanError(`${FAILURE_TEXT[res.reason]}${res.detail ? ` ${res.detail}` : ""}`);
        return;
      }
      setScanSummary(res.summary || `Detected ${res.items.length} food item(s). Review before saving.`);
      setDraftSource("photo_ai");
      setDraftItems(
        res.items.map((item) => ({
          name: item.name,
          quantity: 1,
          unit: item.portion,
          ...(item.grams !== undefined ? { grams: item.grams } : {}),
          nutrients: {
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fat: item.fat,
            fiber: item.fiber,
            iron: item.iron,
            calcium: item.calcium,
            vitaminD: item.vitaminD,
            vitaminB12: item.vitaminB12,
            vitaminC: item.vitaminC,
            zinc: item.zinc,
          },
        })),
      );
      toast.success("Meal analyzed — review and edit before saving.");
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "Could not analyze that photo.");
    } finally {
      setScanning(false);
    }
  };

  const commitDraft = async () => {
    if (!draftItems.length || saving) return;
    setSaving(true);
    try {
      const res = await saveLog({
        data: {
          id: newId(),
          date: draftDate,
          recordedAt: new Date().toISOString(),
          mealType: draftMeal,
          source: draftSource,
          items: draftItems,
          note: draftNote.trim() || null,
        },
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (!res.ok) {
        toast.error(`Could not save meal: ${res.reason}`);
        return;
      }
      queryClient.setQueryData<CaloriePage>(queryKey, (old) => ({
        logs: [res.log, ...(old?.logs ?? [])],
        nextCursor: old?.nextCursor ?? null,
      }));
      setDraftItems([]);
      setDraftNote("");
      setScanSummary(null);
      setSelectedDate(draftDate);
      toast.success("Meal logged");
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (log: CalorieLog) => {
    setEditing(log);
    setEditItems(log.items.map((i) => ({ ...i, nutrients: { ...i.nutrients } })));
    setEditMeal(log.mealType);
    setEditDate(log.date);
    setEditNote(log.note ?? "");
  };

  const saveEdit = async () => {
    if (!editing || !editItems.length || editBusy) return;
    setEditBusy(true);
    try {
      const res = await updateLog({
        data: {
          id: editing.id,
          date: editDate,
          recordedAt: editing.recordedAt,
          mealType: editMeal,
          source: editing.source,
          items: editItems,
          note: editNote.trim() || null,
        },
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (!res.ok) {
        toast.error(`Could not update log: ${res.reason}`);
        return;
      }
      queryClient.setQueryData<CaloriePage>(queryKey, (old) => ({
        logs: (old?.logs ?? []).map((l) => (l.id === res.log.id ? res.log : l)),
        nextCursor: old?.nextCursor ?? null,
      }));
      setEditing(null);
      toast.success("Meal log updated");
    } finally {
      setEditBusy(false);
    }
  };

  const deleteLog = async (id: string) => {
    const res = await removeLog({
      data: { id },
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });
    if (!res.ok) {
      toast.error(`Could not delete log: ${res.reason}`);
      return;
    }
    queryClient.setQueryData<CaloriePage>(queryKey, (old) => ({
      logs: (old?.logs ?? []).filter((l) => l.id !== id),
      nextCursor: old?.nextCursor ?? null,
    }));
    toast.success("Meal log deleted");
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchLogs({ data: { cursor: nextCursor } });
      if (!page.ok) {
        toast.error(`Could not load older logs: ${page.reason}`);
        return;
      }
      queryClient.setQueryData<CaloriePage>(queryKey, (old) => {
        const seen = new Set((old?.logs ?? []).map((l) => l.id));
        return {
          logs: [...(old?.logs ?? []), ...page.logs.filter((l) => !seen.has(l.id))],
          nextCursor: page.nextCursor,
        };
      });
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="grid gap-7">
      {/* 1. Dual Logging: Manual Search + Photo AI */}
      <div className="grid gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SectionHeader
            title="Calorie Counter & Nutrient Tracker"
            subtitle="Log Indian home meals manually or scan a food photo — always reviewed before saving"
          />
          <TactileRadio
            label="Food entry method"
            value={inputMode}
            onChange={(m) => setInputMode(m as InputMode)}
            options={[
              { value: "manual", label: "Manual food", icon: <Utensils {...ic} /> },
              { value: "photo", label: "Photo AI", icon: <Camera {...ic} /> },
            ]}
          />
        </div>

        {inputMode === "manual" ? (
          <div className="grid gap-4 rounded-2xl border bg-secondary/25 p-4 sm:p-5">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              {/* Searchable Food Autocomplete */}
              <div ref={searchBoxRef} className="relative grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="food-search" className="text-xs font-medium text-muted-foreground">
                    Search any food (vada pav, samosa, chaat, dal, roti, pizza…)
                  </label>
                  {diet && (
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={matchDietOnly}
                        onChange={(e) => setMatchDietOnly(e.target.checked)}
                      />
                      My diet only
                    </label>
                  )}
                </div>
                <div className="relative">
                  <Search size={15} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="food-search"
                    value={foodQuery}
                    placeholder="Type e.g. Vada pav, Samosa, Chaat, Biryani, Pizza, Dal…"
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setFoodQuery(e.target.value);
                      setPickedFood(null);
                      setLookupError(null);
                      setDropdownOpen(true);
                    }}
                    className={cn(inputCls, "pl-9 max-md:h-11")}
                  />
                  {foodQuery && (
                    <button
                      type="button"
                      aria-label="Clear food search"
                      onClick={() => {
                        setFoodQuery("");
                        setPickedFood(null);
                      }}
                      className="tap absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-secondary"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                {dropdownOpen && !pickedFood && (
                  <ul
                    role="listbox"
                    aria-label="Matching foods"
                    className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 max-h-72 overflow-y-auto rounded-xl border bg-card p-1 shadow-lg"
                  >
                    {foodOptions.length === 0 ? (
                      <li className="px-3 py-2 text-xs text-muted-foreground">
                        Not in the built-in list yet — use AI lookup below to estimate any dish worldwide.
                      </li>
                    ) : (
                      foodOptions.map((food) => (
                        <li key={food.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setPickedFood(food);
                              setFoodQuery(food.name);
                              setAmountMode("servings");
                              setAmount(1);
                              setDropdownOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary max-md:min-h-11"
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{food.name}</span>
                              <span className="block text-[11px] text-muted-foreground">
                                {CATEGORY_LABEL[food.category]} · {food.servingLabel} ({food.servingGrams} g)
                              </span>
                            </span>
                            <span className="num shrink-0 text-xs font-semibold text-primary">
                              {food.nutrients.calories} kcal
                            </span>
                          </button>
                        </li>
                      ))
                    )}
                    {foodQuery.trim().length >= 2 && (
                      <li className="mt-1 border-t pt-1">
                        <button
                          type="button"
                          disabled={lookingUp}
                          onClick={() => void runGlobalLookup()}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-royal hover:bg-secondary max-md:min-h-11 disabled:opacity-60"
                        >
                          {lookingUp ? (
                            <LoaderCircle size={14} className="shrink-0 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Sparkles size={14} strokeWidth={1.5} className="shrink-0" />
                          )}
                          <span className="min-w-0 truncate">
                            {lookingUp
                              ? `Looking up “${foodQuery.trim()}”…`
                              : `Look up “${foodQuery.trim()}” worldwide with AI`}
                          </span>
                        </button>
                      </li>
                    )}
                  </ul>
                )}
                {lookupError && (
                  <p role="alert" className="text-xs text-zone-danger">
                    {lookupError}
                  </p>
                )}
              </div>

              {/* Separate Quantity / Amount Consumed */}
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="food-qty" className="text-xs font-medium text-muted-foreground">
                    Quantity / Amount consumed
                  </label>
                  <div className="inline-flex rounded-full border bg-card p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setAmountMode("servings");
                        setAmount(1);
                      }}
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-medium transition-colors max-md:min-h-9 max-md:px-3",
                        amountMode === "servings" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                      )}
                    >
                      Servings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAmountMode("grams");
                        setAmount(pickedFood?.servingGrams ?? 100);
                      }}
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-medium transition-colors max-md:min-h-9 max-md:px-3",
                        amountMode === "grams" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                      )}
                    >
                      Grams
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="food-qty"
                    type="number"
                    min="0.1"
                    max={amountMode === "grams" ? 2000 : 20}
                    step={amountMode === "grams" ? "10" : "0.5"}
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(Math.max(0.1, Number(e.target.value) || 0.1))}
                    className={cn(inputCls, "num w-24 max-md:h-11")}
                  />
                  {amountMode === "servings" &&
                    QUICK_QTY.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setAmount(q)}
                        className={cn(
                          "num h-9 rounded-full border px-3 text-xs font-medium transition-colors max-md:h-11",
                          amount === q
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {q}×
                      </button>
                    ))}
                  {amountMode === "grams" && <span className="text-xs text-muted-foreground">grams</span>}
                </div>
              </div>
            </div>

            {/* Live Dynamic Calculation Preview */}
            {pickedFood && previewNutrients && (
              <div className="grid gap-3 rounded-xl border bg-card p-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="grid gap-1.5">
                  <p className="text-sm font-semibold">
                    {pickedFood.name}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {amountMode === "grams" ? `${amount} g` : `${amount} × ${pickedFood.servingLabel}`}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="num font-semibold text-foreground">{previewNutrients.calories} kcal</span>
                    <span className="num">Protein {previewNutrients.protein} g</span>
                    <span className="num">Carbs {previewNutrients.carbs} g</span>
                    <span className="num">Fat {previewNutrients.fat} g</span>
                    <span className="num">Fiber {previewNutrients.fiber} g</span>
                    <span className="num">Iron {previewNutrients.iron} mg</span>
                    <span className="num">Ca {previewNutrients.calcium} mg</span>
                    <span className="num">Vit D {previewNutrients.vitaminD} mcg</span>
                    <span className="num">B12 {previewNutrients.vitaminB12} mcg</span>
                    <span className="num">Vit C {previewNutrients.vitaminC} mg</span>
                  </div>
                </div>
                <button type="button" className={cn(btnPrimary, "shrink-0 max-sm:w-full max-md:h-11")} onClick={addManualFoodToReview}>
                  <Plus {...ic} />
                  Add to meal
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 rounded-2xl border border-dashed bg-secondary/25 p-5 text-center">
            {photoPreview && (
              <img
                src={photoPreview}
                alt="Selected food photo"
                className="mx-auto max-h-48 w-auto rounded-xl border object-cover"
              />
            )}
            <div className="grid justify-items-center gap-2">
              <Sparkles size={22} strokeWidth={1.5} className="text-royal" />
              <p className="max-w-lg text-sm text-muted-foreground">
                Upload or capture a photo of your meal. It passes ArogyaSync’s safety &amp; food moderation check first,
                then Groq Vision AI estimates items and nutrients for you to review and edit. The photo is never stored.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={cn(btnPrimary, "max-md:h-11")}
                disabled={scanning}
                onClick={() => fileRef.current?.click()}
              >
                {scanning ? <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" /> : <Upload {...ic} />}
                {scanning ? "Checking & analyzing…" : "Upload food photo"}
              </button>
              <button
                type="button"
                className={cn(btnQuiet, "max-md:h-11")}
                disabled={scanning}
                onClick={() => cameraRef.current?.click()}
              >
                <Camera {...ic} />
                Use camera
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={FOOD_ACCEPT}
              className="sr-only"
              onChange={(e) => {
                void handlePhotoPick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraRef}
              type="file"
              accept={FOOD_ACCEPT}
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                void handlePhotoPick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {scanError && (
              <p role="alert" className="mx-auto flex max-w-lg items-start gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint px-3 py-2 text-left text-xs leading-relaxed">
                <ShieldAlert size={14} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zone-danger" />
                <span>{scanError}</span>
              </p>
            )}
            {scanSummary && !scanError && (
              <p role="status" className="text-xs font-medium text-zone-normal">
                {scanSummary}
              </p>
            )}
          </div>
        )}

        {draftItems.length > 0 && (
          <EditableItemsForm
            items={draftItems}
            onChange={setDraftItems}
            mealType={draftMeal}
            onMealType={setDraftMeal}
            date={draftDate}
            onDate={setDraftDate}
            note={draftNote}
            onNote={setDraftNote}
            source={draftSource}
            busy={saving}
            submitLabel="Save meal to log"
            onSubmit={() => void commitDraft()}
          />
        )}
      </div>

      {/* 2. Daily Summary & Diet Deficiency / Nutrient Gap Analyzer */}
      <div className="grid gap-5 border-t pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-semibold tracking-tight">Nutrition Summary &amp; Diet Gap Analyzer</h3>
            <p className="text-xs text-muted-foreground">
              {summaryWindow === "daily"
                ? `Logged intake on ${selectedDate} vs ICMR-NIN adult RDA`
                : `7-day rolling average across ${weekSummary.loggedDays} of 7 days ending ${selectedDate}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              max={today}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Summary date"
              className={cn(inputCls, "h-9 w-auto max-md:h-11")}
            />
            <div className="inline-flex rounded-full border bg-card p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSummaryWindow("daily")}
                className={cn(
                  "rounded-full px-3 py-1 font-medium transition-colors max-md:min-h-11",
                  summaryWindow === "daily" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => setSummaryWindow("week")}
                className={cn(
                  "rounded-full px-3 py-1 font-medium transition-colors max-md:min-h-11",
                  summaryWindow === "week" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                7-day avg
              </button>
            </div>
          </div>
        </div>

        {/* Macros + Calories */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">Energy &amp; Macronutrients</span>
              <span className="num text-xl font-semibold">
                {Math.round(activeTotals.calories)}{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {rda.calories} kcal</span>
              </span>
            </div>
            <ProgressRow label="Calories" value={activeTotals.calories} target={rda.calories} unit="kcal" />
            <ProgressRow label="Protein" value={activeTotals.protein} target={rda.protein} unit="g" />
            <ProgressRow label="Carbohydrates" value={activeTotals.carbs} target={rda.carbs} unit="g" />
            <ProgressRow label="Fat" value={activeTotals.fat} target={rda.fat} unit="g" />
            <ProgressRow label="Dietary fiber" value={activeTotals.fiber} target={rda.fiber} unit="g" />
          </div>

          {/* Meal-wise Breakdown */}
          <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:p-5">
            <span className="text-sm font-semibold">Meal-wise breakdown ({selectedDate})</span>
            <dl className="grid grid-cols-2 gap-3 max-[360px]:grid-cols-1">
              {MEAL_TYPES.map((meal) => {
                const entry = daySummary.byMeal[meal];
                return (
                  <div key={meal} className="rounded-xl border bg-secondary/35 p-3">
                    <dt className="text-xs text-muted-foreground">{MEAL_LABEL[meal]}</dt>
                    <dd className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="num text-lg font-semibold">{Math.round(entry.totals.calories)} kcal</span>
                      <span className="num text-[11px] text-muted-foreground">
                        {entry.logs.length} log{entry.logs.length === 1 ? "" : "s"}
                      </span>
                    </dd>
                    <p className="num mt-0.5 text-[11px] text-muted-foreground">
                      Protein {fmtNum(entry.totals.protein)} g · Fiber {fmtNum(entry.totals.fiber)} g
                    </p>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        {/* Nutrient Gap Insights */}
        <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Diet Deficiency &amp; Nutrient Gap Insights</h4>
            <span className="text-[11px] text-muted-foreground">Benchmark: ICMR-NIN adult RDA</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {gaps.map((gap) => (
              <div key={gap.key} className="grid gap-2 rounded-xl border bg-secondary/25 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{gap.label}</span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-medium", GAP_BADGE[gap.status])}>
                    {GAP_STATUS_LABEL[gap.status]}
                  </span>
                </div>
                <ProgressRow
                  label={`${gap.percent}% of daily target`}
                  value={gap.intake}
                  target={gap.rda}
                  unit={gap.unit}
                  barClass={GAP_BAR[gap.status]}
                />
                {gap.status !== "adequate" && (
                  <p className="text-xs leading-relaxed text-muted-foreground">{gap.suggestion}</p>
                )}
              </div>
            ))}
          </div>
          <p className="rounded-xl bg-secondary/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            {CALORIE_DISCLAIMER} Confirm suspected deficiencies with a blood test and your doctor.
          </p>
        </div>
      </div>

      {/* 3. Editable / Deletable Calorie Log History (100-row cursor pagination) */}
      <div className="grid gap-4 border-t pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-semibold tracking-tight">Calorie Log History</h3>
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...MEAL_TYPES] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setHistoryMealFilter(filter)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors max-md:min-h-11",
                  historyMealFilter === filter
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {filter === "all" ? "All meals" : MEAL_LABEL[filter]}
              </button>
            ))}
          </div>
        </div>

        {logsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading your calorie logs…</p>
        ) : logsQuery.isError ? (
          <p role="alert" className="text-sm text-zone-danger">
            Calorie logs could not be loaded. Check your database connection and try again.
          </p>
        ) : filteredHistory.length === 0 ? (
          <p className="rounded-xl border border-dashed px-5 py-8 text-center text-sm text-muted-foreground">
            No meals logged yet. Search a food above or scan a meal photo to begin tracking.
          </p>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card">
            {filteredHistory.map((log) => (
              <li key={log.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-foreground">
                      {MEAL_LABEL[log.mealType]}
                    </span>
                    <span className="num">{log.date}</span>
                    <span>{log.source === "photo_ai" ? "Photo AI (reviewed)" : "Manual"}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium">
                    {log.items.map((i) => `${i.name} (${i.quantity} × ${i.unit})`).join(", ")}
                  </p>
                  <p className="num mt-1 text-xs text-muted-foreground">
                    {Math.round(log.totals.calories)} kcal · Protein {fmtNum(log.totals.protein)} g · Carbs{" "}
                    {fmtNum(log.totals.carbs)} g · Fat {fmtNum(log.totals.fat)} g · Fiber {fmtNum(log.totals.fiber)} g
                    {log.note ? ` · ${log.note}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Edit ${MEAL_LABEL[log.mealType]} log`}
                    onClick={() => openEdit(log)}
                    className={cn(btnQuiet, "h-9 px-3 max-md:h-11")}
                  >
                    <Pencil size={14} strokeWidth={1.5} />
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${MEAL_LABEL[log.mealType]} log`}
                    onClick={() => void deleteLog(log.id)}
                    className={cn(btnQuiet, "h-9 px-3 text-zone-danger hover:text-zone-danger max-md:h-11")}
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {nextCursor && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className={cn(btnQuiet, "justify-self-center max-md:h-11")}
          >
            {loadingMore ? "Loading older logs…" : "Load older logs"}
          </button>
        )}
      </div>

      {/* Edit Log Modal */}
      <RefinedModal
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        icon={<Pencil size={18} strokeWidth={1.5} />}
        title="Edit meal log"
        description="Update items, quantities, meal type, or micronutrients."
        action="Close"
        onAction={() => setEditing(null)}
        wide
      >
        {editing && (
          <div className="p-4 sm:p-5">
            <EditableItemsForm
              items={editItems}
              onChange={setEditItems}
              mealType={editMeal}
              onMealType={setEditMeal}
              date={editDate}
              onDate={setEditDate}
              note={editNote}
              onNote={setEditNote}
              source={editing.source}
              busy={editBusy}
              submitLabel="Save changes"
              onSubmit={() => void saveEdit()}
            />
          </div>
        )}
      </RefinedModal>
    </div>
  );
}
