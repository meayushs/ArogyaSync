import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  Check,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bone } from "@/components/craft/Handoff";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  parseMealQuantity,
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
import { buildDemoDataset } from "@/lib/health/demo";
import { localDate } from "@/lib/health/medications";
import { IMAGE_TYPES, fileProblem } from "@/lib/health/moderation";
import { newId, useHealth } from "@/lib/health/store";
import { enqueueOfflineMutation } from "@/lib/offline-queue";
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
  const ratio = target > 0 ? Math.min(1, Math.max(0, value / target)) : 0;
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
        <span className="min-w-0 font-medium text-foreground">{label}</span>
        <span className="num shrink-0 text-muted-foreground">
          <span className="font-semibold text-foreground">{fmtNum(value)}</span> / {fmtNum(target)} {unit} ({target > 0 ? Math.round((value / target) * 100) : 0}%)
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn(
            "h-full w-full origin-left rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            barClass,
          )}
          style={{ transform: `scaleX(${ratio})` }}
        />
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
  const [qtyDrafts, setQtyDrafts] = useState<Record<number, string>>({});
  const qtyErrors = useMemo(() => {
    const out: Record<number, string> = {};
    items.forEach((item, idx) => {
      const raw = qtyDrafts[idx];
      if (raw === undefined) return;
      const parsed = parseMealQuantity(raw, "servings");
      if (parsed.error) out[idx] = parsed.error;
    });
    return out;
  }, [items, qtyDrafts]);
  const hasQtyError = Object.keys(qtyErrors).length > 0;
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
    <div className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl border-0 bg-card p-4 shadow-mobile dark:bg-surface-mobile md:border md:p-5 md:shadow-none">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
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
        <div className="grid gap-1 text-xs text-muted-foreground">
          <span id={`cal-meal-type-label-${source}`}>Meal</span>
          <Select value={mealType} onValueChange={(v) => onMealType(v as MealType)}>
            <SelectTrigger aria-labelledby={`cal-meal-type-label-${source}`} className="h-11 rounded-2xl bg-card text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEAL_TYPES.map((m) => (
                <SelectItem key={m} value={m}>
                  {MEAL_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Date
          <input
            type="date"
            max={localDate()}
            className={cn(inputCls, "num max-md:h-11")}
            value={date}
            onChange={(e) => onDate(e.target.value)}
          />
        </label>
      </div>

      <ul className="grid min-w-0 grid-cols-1 divide-y divide-border/70 md:gap-3 md:divide-y-0">
        {items.map((item, idx) => (
          <li key={`${item.foodId ?? "ai"}-${idx}`} className="grid min-w-0 gap-3 border-0 bg-transparent px-0 py-3 first:pt-1 last:pb-1 md:rounded-xl md:border md:bg-secondary/35 md:p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_5.5rem_minmax(0,1fr)]">
                <label className="grid min-w-0 gap-1 text-[11px] text-muted-foreground">
                  Food item
                  <input
                    className={cn(inputCls, "h-9 bg-card text-base md:text-sm max-md:h-11")}
                    value={item.name}
                    maxLength={120}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-[11px] text-muted-foreground">
                  Qty
                  <input
                    type="number"
                    min="0.1"
                    max="20"
                    step="0.1"
                    inputMode="decimal"
                    aria-invalid={qtyErrors[idx] ? true : undefined}
                    aria-describedby={qtyErrors[idx] ? `edit-qty-err-${source}-${idx}` : undefined}
                    className={cn(
                      inputCls,
                      "num h-9 bg-card text-base md:text-sm max-md:h-11",
                      qtyErrors[idx] && "border-zone-danger focus:border-zone-danger",
                    )}
                    value={qtyDrafts[idx] ?? String(item.quantity)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setQtyDrafts((prev) => ({ ...prev, [idx]: raw }));
                      const parsed = parseMealQuantity(raw, "servings");
                      if (parsed.value !== null) scaleItemQty(idx, parsed.value);
                    }}
                    onBlur={() => {
                      const raw = qtyDrafts[idx];
                      if (raw === undefined) return;
                      const parsed = parseMealQuantity(raw, "servings");
                      if (parsed.value !== null) {
                        setQtyDrafts((prev) => {
                          const next = { ...prev };
                          delete next[idx];
                          return next;
                        });
                      }
                    }}
                  />
                  {qtyErrors[idx] && (
                    <span id={`edit-qty-err-${source}-${idx}`} role="alert" className="text-[11px] font-medium text-zone-danger">
                      {qtyErrors[idx]}
                    </span>
                  )}
                </label>
                <label className="grid min-w-0 gap-1 text-[11px] text-muted-foreground">
                  Unit
                  <input
                    className={cn(inputCls, "h-9 bg-card text-base md:text-sm max-md:h-11")}
                    value={item.unit}
                    maxLength={40}
                    onChange={(e) => updateItem(idx, { unit: e.target.value })}
                  />
                </label>
              </div>
              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() => {
                  setQtyDrafts({});
                  onChange(items.filter((_, i) => i !== idx));
                }}
                className="tap mt-4 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-zone-danger max-md:size-11"
              >
                <Trash2 size={15} strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(["calories", "protein", "carbs", "fat", "fiber"] as const).map((k) => (
                <label key={k} className="grid min-w-0 gap-0.5 text-[11px] text-muted-foreground">
                  <span>
                    {NUTRIENT_META[k].short} ({NUTRIENT_META[k].unit})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step={k === "calories" ? "1" : "0.1"}
                    inputMode="decimal"
                    className={cn(inputCls, "num h-8 bg-card text-base md:text-xs max-md:h-11")}
                    value={item.nutrients[k]}
                    onChange={(e) => updateNutrient(idx, k, e.target.value)}
                  />
                </label>
              ))}
            </div>

            <details className="text-xs">
              <summary className="flex cursor-pointer select-none items-center rounded-lg text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">
                Edit micronutrients (Iron, Calcium, Vit D, B12, Vit C, Zinc)
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                {(["iron", "calcium", "vitaminD", "vitaminB12", "vitaminC", "zinc"] as const).map((k) => (
                  <label key={k} className="grid min-w-0 gap-0.5 text-[11px] text-muted-foreground">
                    <span>
                      {NUTRIENT_META[k].short} ({NUTRIENT_META[k].unit})
                    </span>
                    <input
                      type="number"
                      min="0"
                      step={k === "vitaminB12" ? "0.01" : "0.1"}
                      inputMode="decimal"
                      className={cn(inputCls, "num h-8 bg-card text-base max-md:h-11 max-md:px-2 md:text-xs")}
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
          className={cn(inputCls, "min-w-0 flex-1 max-sm:w-full max-sm:flex-none max-sm:basis-full sm:max-w-xs md:h-10")}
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
          disabled={busy || hasQtyError || items.length === 0 || items.some((i) => !i.name.trim())}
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
  const { profile, account, userId, isDemo } = useHealth();
  const [demoLogs, setDemoLogs] = useState<CalorieLog[]>(() => (isDemo ? buildDemoDataset().calorieLogs : []));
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
    enabled: !isDemo,
    staleTime: 30_000,
  });

  const logs = isDemo ? demoLogs : (logsQuery.data?.logs ?? []);
  const nextCursor = isDemo ? null : (logsQuery.data?.nextCursor ?? null);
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
  const [amountText, setAmountText] = useState<string>("1");
  const parsedAmount = useMemo(() => parseMealQuantity(amountText, amountMode), [amountText, amountMode]);
  const amount = parsedAmount.value ?? 0;
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [dropdownOpen]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmDeleteId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmDeleteId]);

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
      setAmountText("1");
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
    if (!pickedFood || parsedAmount.value === null) return null;
    return nutrientsForFood(pickedFood, amountMode, parsedAmount.value);
  }, [pickedFood, amountMode, parsedAmount.value]);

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
    if (!pickedFood || !previewNutrients || parsedAmount.value === null) return;
    const validAmount = parsedAmount.value;
    const item: CalorieItem = {
      foodId: pickedFood.id,
      name: pickedFood.name,
      quantity: amountMode === "servings" ? validAmount : Math.round((validAmount / Math.max(1, pickedFood.servingGrams)) * 100) / 100,
      unit: amountMode === "grams" ? `${validAmount} g` : pickedFood.servingLabel,
      grams: amountMode === "grams" ? validAmount : Math.round(pickedFood.servingGrams * validAmount),
      nutrients: previewNutrients,
    };
    setDraftSource("manual");
    setDraftItems((list) => [...list, item]);
    setPickedFood(null);
    setFoodQuery("");
    setAmountText("1");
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
    const id = newId();
    const payload = {
      id,
      date: draftDate,
      recordedAt: new Date().toISOString(),
      mealType: draftMeal,
      source: draftSource,
      items: draftItems,
      note: draftNote.trim() || null,
    };
    const optimisticLog: CalorieLog = { ...payload, totals: sumNutrients(draftItems) };
    try {
      if (isDemo) {
        setDemoLogs((old) => [optimisticLog, ...old]);
        setDraftItems([]);
        setDraftNote("");
        setScanSummary(null);
        setSelectedDate(draftDate);
        toast("Meal added to Demo Mode session only");
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const queued = await enqueueOfflineMutation({ idempotencyKey: id, userId, kind: "calorie_log", payload });
        if (!queued.ok) {
          toast.error(queued.quotaExceeded ? "Device storage is full — reconnect to save this meal." : "Could not queue meal offline.");
          return;
        }
        window.dispatchEvent(new Event("arogyasync:offline-queue"));
        queryClient.setQueryData<CaloriePage>(queryKey, (old) => ({ logs: [optimisticLog, ...(old?.logs ?? [])], nextCursor: old?.nextCursor ?? null }));
        setDraftItems([]);
        setDraftNote("");
        setScanSummary(null);
        setSelectedDate(draftDate);
        toast("Saved offline — will sync automatically when back online.");
        return;
      }
      const res = await saveLog({
        data: payload,
        headers: { "Idempotency-Key": id },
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
    } catch {
      const queued = await enqueueOfflineMutation({ idempotencyKey: id, userId, kind: "calorie_log", payload });
      if (queued.ok) {
        window.dispatchEvent(new Event("arogyasync:offline-queue"));
        queryClient.setQueryData<CaloriePage>(queryKey, (old) => ({ logs: [optimisticLog, ...(old?.logs ?? [])], nextCursor: old?.nextCursor ?? null }));
        setDraftItems([]);
        setDraftNote("");
        setScanSummary(null);
        setSelectedDate(draftDate);
        toast("Network dropped — meal queued offline for automatic sync.");
      } else {
        toast.error("Could not save meal. Check your connection and try again.");
      }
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
    <div className="grid min-w-0 grid-cols-1 gap-7">
      {/* 1. Dual Logging: Manual Search + Photo AI */}
      <div className="grid min-w-0 grid-cols-1 gap-5">
        <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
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
          <div className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl border-0 bg-card p-4 shadow-mobile dark:bg-surface-mobile md:border md:bg-secondary/25 md:p-5 md:shadow-none">
            <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              {/* Searchable Food Autocomplete */}
              <div ref={searchBoxRef} className="relative grid min-w-0 grid-cols-1 gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="food-search" className="text-xs font-medium text-muted-foreground">
                    Search any food (vada pav, samosa, chaat, dal, roti, pizza…)
                  </label>
                  {diet && (
                    <label htmlFor="cal-match-diet" className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground max-md:min-h-10">
                      <CheckboxPrimitive.Root
                        id="cal-match-diet"
                        checked={matchDietOnly}
                        onCheckedChange={(v) => setMatchDietOnly(v === true)}
                        className="grid size-4 shrink-0 place-items-center rounded-[5px] border-[1.5px] border-primary/40 bg-card outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                      >
                        <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                          <Check size={11} strokeWidth={2.75} />
                        </CheckboxPrimitive.Indicator>
                      </CheckboxPrimitive.Root>
                      <span>My diet only</span>
                    </label>
                  )}
                </div>
                <div className="relative">
                  <Search size={15} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="food-search"
                    role="combobox"
                    aria-expanded={dropdownOpen && !pickedFood}
                    aria-controls="food-listbox"
                    aria-autocomplete="list"
                    value={foodQuery}
                    placeholder="Type e.g. Vada pav, Samosa, Chaat, Biryani, Pizza, Dal…"
                    onFocus={() => setDropdownOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setDropdownOpen(false);
                    }}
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
                    id="food-listbox"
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
                        <li key={food.id} role="option" aria-selected={false}>
                          <button
                            type="button"
                            onClick={() => {
                              setPickedFood(food);
                              setFoodQuery(food.name);
                              setAmountMode("servings");
                              setAmountText("1");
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
                            <Search size={14} strokeWidth={1.6} className="shrink-0" />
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
              <div className="grid min-w-0 grid-cols-1 gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <label htmlFor="food-qty" className="text-xs font-medium text-muted-foreground">
                    Quantity / Amount consumed
                  </label>
                  <SquashToggle
                    size="sm"
                    label="Quantity unit"
                    value={amountMode}
                    onChange={(next) => {
                      setAmountMode(next);
                      setAmountText(String(next === "servings" ? 1 : pickedFood?.servingGrams ?? 100));
                    }}
                    options={[
                      { value: "servings", label: "Servings" },
                      { value: "grams", label: "Grams" },
                    ]}
                  />
                </div>
                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                  <input
                    id="food-qty"
                    type="number"
                    min="0.1"
                    max={amountMode === "grams" ? 2000 : 20}
                    step={amountMode === "grams" ? "10" : "0.5"}
                    inputMode="decimal"
                    aria-invalid={parsedAmount.error ? true : undefined}
                    aria-describedby={parsedAmount.error ? "food-qty-error" : undefined}
                    value={amountText}
                    onChange={(e) => setAmountText(e.target.value)}
                    className={cn(
                      inputCls,
                      "num w-24 shrink-0 text-base md:text-[15px] max-md:h-11 max-sm:w-20",
                      parsedAmount.error && "border-zone-danger focus:border-zone-danger",
                    )}
                  />
                  {amountMode === "servings" && (
                    <div className="momentum-strip no-scrollbar min-w-0 max-w-full overflow-x-auto py-0.5">
                      <SquashToggle
                        size="sm"
                        label="Quick serving multiplier"
                        value={QUICK_QTY.includes(amount as (typeof QUICK_QTY)[number]) ? String(amount) : ""}
                        onChange={(next) => setAmountText(next)}
                        className="num"
                        itemClassName="px-2.5 max-sm:px-2"
                        options={QUICK_QTY.map((q) => ({ value: String(q), label: `${q}×` }))}
                      />
                    </div>
                  )}
                  {amountMode === "grams" && <span className="text-xs text-muted-foreground">grams</span>}
                </div>
                {parsedAmount.error && (
                  <p id="food-qty-error" role="alert" className="text-xs font-medium text-zone-danger">
                    {parsedAmount.error}
                  </p>
                )}
              </div>
            </div>

            {/* Live Dynamic Calculation Preview */}
            {pickedFood && previewNutrients && (
              <div className="grid min-w-0 gap-3 rounded-xl border-0 bg-secondary/45 p-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center md:border md:bg-card">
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
              <Camera size={22} strokeWidth={1.5} className="text-royal" />
              <p className="max-w-lg text-sm text-muted-foreground">
                Upload or capture a photo of your meal. It passes ArogyaSync’s safety &amp; food
                moderation check via Groq&apos;s external API first (only this photo is sent; core
                logs stay in Mumbai ap-south-1).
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
              aria-label="Upload meal photo"
              tabIndex={-1}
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
              aria-label="Capture meal photo with camera"
              tabIndex={-1}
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
      <div className="grid min-w-0 grid-cols-1 gap-5 border-t pt-6">
        <div className="flex min-w-0 flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="break-words text-lg font-semibold tracking-tight">Nutrition Summary &amp; Diet Gap Analyzer</h3>
            <p className="break-words text-xs leading-relaxed text-muted-foreground">
              {summaryWindow === "daily" ? (
                <>
                  Logged intake on <span className="num">{selectedDate}</span> vs ICMR-NIN adult RDA
                </>
              ) : (
                <>
                  <span className="num">7</span>-day rolling average across{" "}
                  <span className="num">{weekSummary.loggedDays}</span> of <span className="num">7</span> days ending{" "}
                  <span className="num">{selectedDate}</span>
                </>
              )}
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-col items-stretch gap-2 min-[460px]:flex-row min-[460px]:items-center sm:w-auto">
            <input
              type="date"
              max={today}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Summary date"
              className={cn(inputCls, "h-11 w-full min-w-0 border-0 bg-secondary/80 text-base min-[460px]:w-auto md:h-9 md:border md:border-input md:bg-card md:text-[15px]")}
            />
            <SquashToggle
              size="sm"
              label="Summary window"
              value={summaryWindow}
              onChange={setSummaryWindow}
              className="w-fit shrink-0"
              options={[
                { value: "daily", label: "Daily" },
                { value: "week", label: "7-day avg" },
              ]}
            />
          </div>
        </div>

        {/* Macros + Calories */}
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border-0 bg-card p-4 shadow-mobile dark:bg-surface-mobile md:border md:p-5 md:shadow-none">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="text-sm font-semibold">Energy &amp; Macronutrients</span>
              {(() => {
                const kcalRatio = rda.calories > 0 ? activeTotals.calories / rda.calories : 0;
                const badge =
                  activeTotals.calories <= 0
                    ? { label: "No logs yet", cls: "bg-secondary text-muted-foreground" }
                    : kcalRatio > 1.1
                      ? { label: "Above target", cls: "bg-zone-borderline-tint text-zone-borderline" }
                      : kcalRatio >= 0.65
                        ? { label: "On track", cls: "bg-zone-normal-tint text-zone-normal" }
                        : { label: "In progress", cls: "bg-secondary text-foreground" };
                return (
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 font-brand text-[11px] font-medium", badge.cls)}>
                    {badge.label}
                  </span>
                );
              })()}
            </div>
            <p className="num text-2xl font-semibold tracking-tight">
              {Math.round(activeTotals.calories)}{" "}
              <span className="text-xs font-normal text-muted-foreground">/ {rda.calories} kcal</span>
            </p>
            <ProgressRow label="Calories" value={activeTotals.calories} target={rda.calories} unit="kcal" />
            <ProgressRow label="Protein" value={activeTotals.protein} target={rda.protein} unit="g" />
            <ProgressRow label="Carbohydrates" value={activeTotals.carbs} target={rda.carbs} unit="g" />
            <ProgressRow label="Fat" value={activeTotals.fat} target={rda.fat} unit="g" />
            <ProgressRow label="Dietary fiber" value={activeTotals.fiber} target={rda.fiber} unit="g" />
          </div>

          {/* Meal-wise Breakdown: borderless grouped list with inset dividers on mobile, 2×2 cards on desktop */}
          <div className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border-0 bg-card p-4 shadow-mobile dark:bg-surface-mobile md:border md:p-5 md:shadow-none">
            <span className="break-words text-sm font-semibold">
              Meal-wise breakdown (<span className="num">{selectedDate}</span>)
            </span>
            <dl className="grid min-w-0 grid-cols-1 divide-y divide-border/70 md:grid-cols-2 md:gap-3 md:divide-y-0">
              {MEAL_TYPES.map((meal) => {
                const entry = daySummary.byMeal[meal];
                return (
                  <div
                    key={meal}
                    className="flex min-w-0 items-center justify-between gap-3 border-0 bg-transparent px-0 py-3 first:pt-1 last:pb-1 md:block md:rounded-xl md:border md:bg-secondary/35 md:p-3"
                  >
                    <div className="min-w-0">
                      <dt className="font-brand text-sm font-medium text-foreground md:font-sans md:text-xs md:font-normal md:text-muted-foreground">
                        {MEAL_LABEL[meal]}
                      </dt>
                      <p className="num mt-0.5 break-words text-[11px] text-muted-foreground md:hidden">
                        Protein {fmtNum(entry.totals.protein)} g · Fiber {fmtNum(entry.totals.fiber)} g · {entry.logs.length} log{entry.logs.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <dd className="shrink-0 text-right md:mt-1 md:flex md:flex-wrap md:items-baseline md:justify-between md:gap-x-2 md:text-left">
                      <span className="num text-[15px] font-semibold md:text-lg">{Math.round(entry.totals.calories)} kcal</span>
                      <span className="num hidden text-[11px] text-muted-foreground md:inline">
                        {entry.logs.length} log{entry.logs.length === 1 ? "" : "s"}
                      </span>
                    </dd>
                    <p className="num mt-0.5 hidden text-[11px] text-muted-foreground md:block">
                      Protein {fmtNum(entry.totals.protein)} g · Fiber {fmtNum(entry.totals.fiber)} g
                    </p>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        {/* Nutrient Gap Insights: single tonal group with inset dividers on mobile */}
        <div className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border-0 bg-card p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:bg-surface-mobile md:border md:p-5 md:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Diet Deficiency &amp; Nutrient Gap Insights</h4>
            <span className="text-[11px] text-muted-foreground">Benchmark: ICMR-NIN adult RDA</span>
          </div>
          <div className="grid min-w-0 grid-cols-1 divide-y divide-border/70 md:grid-cols-2 md:gap-3 md:divide-y-0">
            {gaps.map((gap) => (
              <div
                key={gap.key}
                className="grid min-w-0 gap-2 border-0 bg-transparent px-0 py-3.5 first:pt-1 last:pb-1 md:rounded-xl md:border md:bg-secondary/25 md:p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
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
      <div className="grid min-w-0 grid-cols-1 gap-4 border-t pt-6">
        <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-semibold tracking-tight">Calorie Log History</h3>
          <div className="momentum-strip no-scrollbar w-full min-w-0 max-w-full overflow-x-auto pb-0.5 sm:w-auto">
            <SquashToggle
              size="sm"
              label="Filter meal history"
              value={historyMealFilter}
              onChange={setHistoryMealFilter}
              options={(["all", ...MEAL_TYPES] as const).map((filter) => ({
                value: filter,
                label: filter === "all" ? "All meals" : MEAL_LABEL[filter],
              }))}
            />
          </div>
        </div>

        {logsQuery.isLoading ? (
          <div aria-label="Loading calorie logs" className="grid gap-3">
            <Bone className="h-24 rounded-2xl" />
            <Bone className="h-24 rounded-2xl" />
          </div>
        ) : logsQuery.isError ? (
          <div role="alert" className="grid gap-3 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-4 text-sm">
            <p className="text-foreground">
              Calorie logs could not be loaded. Check your connection and try again.
            </p>
            <button type="button" className={`${btnQuiet} justify-self-start`} onClick={() => void logsQuery.refetch()}>
              Try again
            </button>
          </div>
        ) : filteredHistory.length === 0 ? (
          <p className="rounded-xl border border-dashed px-5 py-8 text-center text-sm text-muted-foreground">
            No meals logged yet. Search a food above or scan a meal photo to begin tracking.
          </p>
        ) : (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border-0 bg-card shadow-mobile dark:bg-surface-mobile md:border md:shadow-none">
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
                  <p className="mt-1.5 break-words text-sm font-medium">
                    {log.items.map((i) => `${i.name} (${i.quantity} × ${i.unit})`).join(", ")}
                  </p>
                  <p className="num mt-1 text-xs text-muted-foreground">
                    {Math.round(log.totals.calories)} kcal · Protein {fmtNum(log.totals.protein)} g · Carbs{" "}
                    {fmtNum(log.totals.carbs)} g · Fat {fmtNum(log.totals.fat)} g · Fiber {fmtNum(log.totals.fiber)} g
                    {log.note ? ` · ${log.note}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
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
                    onClick={() => setConfirmDeleteId(log.id)}
                    className={cn(btnQuiet, "h-9 px-3 text-zone-danger hover:text-zone-danger max-md:h-11")}
                  >
                    <Trash2 aria-hidden size={14} strokeWidth={1.5} />
                    Delete
                  </button>
                  {confirmDeleteId === log.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void deleteLog(log.id);
                      }}
                      className={cn(btnQuiet, "h-9 border-zone-danger/50 bg-zone-danger-tint px-3 text-zone-danger hover:text-zone-danger max-md:h-11")}
                    >
                      Confirm
                    </button>
                  )}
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
