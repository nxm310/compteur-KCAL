/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { format, addDays, subDays, isSameDay, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { 
  Menu, 
  User, 
  Flame, 
  Target, 
  Leaf, 
  BarChart3, 
  Sun, 
  Moon, 
  Apple, 
  Croissant,
  Plus, 
  RefreshCw,
  Footprints,
  Scan,
  X,
  Trash2,
  ChevronRight,
  Loader2,
  ChevronLeft,
  Calendar as CalendarIcon,
  Save,
  ArrowLeft,
  Scale,
  Dna,
  Droplets,
  Wheat,
  History,
  Bike,
  Dumbbell,
  Timer,
  Activity as ActivityIcon,
  Wind,
  Download,
  Upload,
  Zap,
  ChevronDown,
  UserCheck,
  Search,
  Star,
  Sparkles,
  AlertCircle,
  ChefHat,
  Utensils,
  Pencil,
  Cpu,
  Camera,
  Settings,
  Bot,
  Check,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Scanner, ScannerHandle } from "@/components/Scanner";
import { fetchProductByBarcode, searchProductsByName, fetchNutritionData, OFFProduct, UnifiedProduct } from "@/services/foodService";
import {
  AiProvider,
  AiFoodResult,
  AI_PROVIDERS,
  DEFAULT_AI_PROVIDER,
  GeminiThinkingLevel,
  GEMINI_THINKING_LEVELS,
  DEFAULT_GEMINI_THINKING_LEVEL,
  analyzeFoodImage,
  analyzeFoodText,
} from "@/services/aiService";

export const DEFAULT_GEMINI_MODEL = AI_PROVIDERS.gemini.defaultModel;
export const GEMINI_SUGGESTED_MODELS = AI_PROVIDERS.gemini.models;

const LEGACY_GEMINI_MODELS = new Set([
  "gemini-4-argon",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
]);

interface LoggedProduct {
  id: string;
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  quantityGrams: number;
  imageUrl?: string;
  ingredients?: { id: string; name: string; kcalPer100g: number; proteinPer100g: number; carbsPer100g: number; fatPer100g: number; quantity: number; imageUrl?: string }[];
}

const compressAndResizeImage = (base64Str: string, maxWidth = 200, maxHeight = 200): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      } else {
        resolve(base64Str);
      }
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

interface MealState {
  title: string;
  icon: any;
  color: string;
  bg?: string;
  products: LoggedProduct[];
}

interface Activity {
  id: string;
  name: string;
  calories: number;
}

interface UserProfile {
  currentWeight: number;
  startWeight: number;
  goalWeight: number;
  calorieGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  sex: Sex;
  age: number;
  height: number;
  activityLevel: ActivityLevel;
}

type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
type Sex = "male" | "female";

const DEFAULT_PROFILE: UserProfile = {
  currentWeight: 75,
  startWeight: 75,
  goalWeight: 70,
  calorieGoal: 2000,
  proteinGoal: 150,
  carbsGoal: 200,
  fatGoal: 65,
  sex: "male",
  age: 30,
  height: 175,
  activityLevel: "moderate",
};

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: "Sédentaire",
  light: "Légèrement actif",
  moderate: "Modérément actif",
  active: "Très actif",
  very_active: "Extrêmement actif",
};

const PROTEIN_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.0,
  light: 1.2,
  moderate: 1.5,
  active: 1.8,
  very_active: 2.0,
};

interface MacroRecommendation {
  tdee: number;
  bmr: number;
  protein: number;
  carbs: number;
  fat: number;
  source: string;
}

const computeRecommendations = (profile: UserProfile): MacroRecommendation => {
  const { sex, age, currentWeight, height, activityLevel, calorieGoal } = profile;

  const bmr = sex === "male"
    ? 10 * currentWeight + 6.25 * height - 5 * age + 5
    : 10 * currentWeight + 6.25 * height - 5 * age - 161;

  const tdee = Math.round(bmr * ACTIVITY_FACTORS[activityLevel]);
  const kcal = calorieGoal > 0 ? calorieGoal : tdee;

  const protein = Math.round(currentWeight * PROTEIN_FACTORS[activityLevel]);
  const fat = Math.round((kcal * 0.35) / 9);
  const carbs = Math.round(Math.max(0, kcal - protein * 4 - fat * 9) / 4);

  return {
    tdee,
    bmr: Math.round(bmr),
    protein,
    carbs,
    fat,
    source: "Mifflin-St Jeor + ANSES 2021",
  };
};

const CURRENT_VERSION = "2026-04-12T14:48:00Z";

const ICON_MAP: Record<string, any> = {
  Sun,
  Moon,
  Apple,
  Croissant
};

const INITIAL_MEALS: MealState[] = [
  { title: "Petit-déj", icon: "Croissant", color: "text-orange-500", bg: "bg-orange-50", products: [] },
  { title: "Déjeuner", icon: "Sun", color: "text-yellow-500", bg: "bg-yellow-50", products: [] },
  { title: "Dîner", icon: "Moon", color: "text-indigo-500", bg: "bg-indigo-50", products: [] },
  { title: "En-cas", icon: "Apple", color: "text-red-500", bg: "bg-red-50", products: [] },
];

const MEAL_CARD_THEMES: Record<
  string,
  {
    cardBg: string;
    border: string;
    iconColor: string;
    accentGlow: string;
  }
> = {
  "Petit-déj": {
    cardBg: "bg-orange-50/90 dark:bg-gradient-to-br dark:from-orange-950/40 dark:to-slate-900/90",
    border: "border border-orange-200/80 dark:border-orange-500/30",
    iconColor: "text-orange-500 dark:text-orange-400",
    accentGlow: "shadow-orange-500/5 dark:shadow-orange-950/30",
  },
  "Déjeuner": {
    cardBg: "bg-yellow-50/90 dark:bg-gradient-to-br dark:from-amber-950/40 dark:to-slate-900/90",
    border: "border border-yellow-200/80 dark:border-amber-500/30",
    iconColor: "text-yellow-500 dark:text-amber-400",
    accentGlow: "shadow-amber-500/5 dark:shadow-amber-950/30",
  },
  "Dîner": {
    cardBg: "bg-indigo-50/90 dark:bg-gradient-to-br dark:from-indigo-950/40 dark:to-slate-900/90",
    border: "border border-indigo-200/80 dark:border-indigo-500/30",
    iconColor: "text-indigo-500 dark:text-indigo-400",
    accentGlow: "shadow-indigo-500/5 dark:shadow-indigo-950/30",
  },
  "En-cas": {
    cardBg: "bg-red-50/90 dark:bg-gradient-to-br dark:from-rose-950/40 dark:to-slate-900/90",
    border: "border border-red-200/80 dark:border-rose-500/30",
    iconColor: "text-red-500 dark:text-rose-400",
    accentGlow: "shadow-rose-500/5 dark:shadow-rose-950/30",
  },
};

export default function App() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<"dashboard" | "profile">("dashboard");
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem("calo_profile_v2");
      return saved ? JSON.parse(saved) : DEFAULT_PROFILE;
    } catch (e) {
      console.error("Error parsing profile:", e);
      return DEFAULT_PROFILE;
    }
  });

  const [mealsByDate, setMealsByDate] = useState<Record<string, MealState[]>>(() => {
    try {
      const saved = localStorage.getItem("calo_meals_v2");
      if (!saved) return {};
      const parsed = JSON.parse(saved);
      const BG_MAP: Record<string, string> = {
        "Petit-déj": "bg-orange-50",
        "Déjeuner": "bg-yellow-50",
        "Dîner": "bg-indigo-50",
        "En-cas": "bg-red-50",
      };
      Object.keys(parsed).forEach(date => {
        parsed[date] = parsed[date].map((meal: any) => {
          if (meal.title === "Petit-déj" && meal.icon === "Sun") {
            return { ...meal, icon: "Croissant", color: "text-orange-500", bg: "bg-orange-50" };
          }
          if (!meal.bg) {
            return { ...meal, bg: BG_MAP[meal.title] || "bg-slate-50" };
          }
          return meal;
        });
      });
      return parsed;
    } catch (e) {
      console.error("Error parsing meals:", e);
      return {};
    }
  });

  const dateKey = format(currentDate, "yyyy-MM-dd");
  const meals = useMemo(() => mealsByDate[dateKey] || INITIAL_MEALS, [mealsByDate, dateKey]);

  useEffect(() => {
    try {
      localStorage.setItem("calo_profile_v2", JSON.stringify(profile));
    } catch (e) {
      console.error("Error saving profile:", e);
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem("calo_meals_v2", JSON.stringify(mealsByDate));
    } catch (e) {
      console.error("Error saving meals:", e);
    }
  }, [mealsByDate]);

  const setMeals = (newMeals: MealState[]) => {
    setMealsByDate(prev => ({
      ...prev,
      [dateKey]: newMeals
    }));
  };

  const [activitiesByDate, setActivitiesByDate] = useState<Record<string, Activity[]>>(() => {
    try {
      const saved = localStorage.getItem("calo_activities_v2");
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      console.error("Error parsing activities:", e);
      return {};
    }
  });

  const activities = useMemo(() => activitiesByDate[dateKey] || [], [activitiesByDate, dateKey]);

  useEffect(() => {
    try {
      localStorage.setItem("calo_activities_v2", JSON.stringify(activitiesByDate));
    } catch (e) {
      console.error("Error saving activities:", e);
    }
  }, [activitiesByDate]);

  const setActivities = (newActivities: Activity[]) => {
    setActivitiesByDate(prev => ({
      ...prev,
      [dateKey]: newActivities
    }));
  };

  // ─── Favorites & History search ──────────────────────────────────────────
  const [favorites, setFavorites] = useState<LoggedProduct[]>(() => {
    try {
      const saved = localStorage.getItem("calo_favorites_v2");
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        let historyList: LoggedProduct[] = [];
        try {
          const savedHistory = localStorage.getItem("calo_history_v2");
          if (savedHistory) historyList = JSON.parse(savedHistory);
        } catch {}
        
        const cleanFavs: LoggedProduct[] = [];
        const seenNames = new Set<string>();

        parsed.forEach(item => {
          let productObj: any = item;
          if (typeof item === "string") {
            const histProduct = historyList.find(hp => hp.name === item);
            productObj = histProduct || {
              id: Math.random().toString(36).substring(2, 9),
              name: item,
              kcalPer100g: 0,
              proteinPer100g: 0,
              carbsPer100g: 0,
              fatPer100g: 0,
              quantityGrams: 100,
            };
          }

          if (!productObj || typeof productObj !== "object") return;
          const name = (productObj.name || "Produit inconnu").trim();
          if (seenNames.has(name)) return;
          seenNames.add(name);

          cleanFavs.push({
            id: productObj.id || Math.random().toString(36).substring(2, 9),
            name: name,
            kcalPer100g: isNaN(Number(productObj.kcalPer100g)) ? 0 : Number(productObj.kcalPer100g),
            proteinPer100g: isNaN(Number(productObj.proteinPer100g)) ? 0 : Number(productObj.proteinPer100g),
            carbsPer100g: isNaN(Number(productObj.carbsPer100g)) ? 0 : Number(productObj.carbsPer100g),
            fatPer100g: isNaN(Number(productObj.fatPer100g)) ? 0 : Number(productObj.fatPer100g),
            quantityGrams: isNaN(Number(productObj.quantityGrams)) ? 100 : Number(productObj.quantityGrams),
            imageUrl: productObj.imageUrl || "",
            ingredients: productObj.ingredients
          });
        });

        return cleanFavs;
      }
      return [];
    } catch { return []; }
  });

  const [historySearch, setHistorySearch] = useState("");
  const [historyTab, setHistoryTab] = useState<"recent" | "favorites">("recent");

  useEffect(() => {
    try {
      localStorage.setItem("calo_favorites_v2", JSON.stringify(favorites));
    } catch (e) {
      console.error("Error saving favorites:", e);
    }
  }, [favorites]);

  const toggleFavorite = useCallback((product: LoggedProduct) => {
    setFavorites(prev => {
      const exists = prev.some(p => p.name === product.name);
      if (exists) {
        return prev.filter(p => p.name !== product.name);
      } else {
        return [...prev, product];
      }
    });
  }, []);

  // ─── Scanner & UI state ───────────────────────────────────────────────────
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const scannerRef = useRef<ScannerHandle>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const historyScrollRef = useRef<HTMLDivElement>(null);

  // iOS fix : force scroll activation au premier rendu du dialog
  useEffect(() => {
    if (!isHistoryOpen) return;
    const timer = setTimeout(() => {
      if (historyScrollRef.current) {
        historyScrollRef.current.scrollTop = 1;
        historyScrollRef.current.scrollTop = 0;
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [isHistoryOpen]);

  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);

  // --- Recipe states ---
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [recipeName, setRecipeName] = useState("");
  const [recipeIngredients, setRecipeIngredients] = useState<{ id: string; product: LoggedProduct; quantity: number }[]>([]);
  const [recipeSearchQuery, setRecipeSearchQuery] = useState("");
  const [recipeSearchTab, setRecipeSearchTab] = useState<"recent" | "favorites">("recent");
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [recipeImageUrl, setRecipeImageUrl] = useState("");
  const [isScanningForRecipe, setIsScanningForRecipe] = useState(false);
  const [reopenProductModalAfterRecipeSave, setReopenProductModalAfterRecipeSave] = useState(false);
  const [recipeModalActiveTab, setRecipeModalActiveTab] = useState<"create" | "list">("create");

  // --- Multi-Provider AI states (Gemini, OpenAI, Mistral) ---
  const [isGeminiModalOpen, setIsGeminiModalOpen] = useState(false);
  const [geminiImage, setGeminiImage] = useState<string | null>(null);
  const [isGeminiLoading, setIsGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [geminiSelectedMealIndex, setGeminiSelectedMealIndex] = useState<number>(1);
  const [geminiName, setGeminiName] = useState("");
  const [geminiWeight, setGeminiWeight] = useState<string | number>("");
  const [geminiKcal, setGeminiKcal] = useState<string | number>("");
  const [geminiProtein, setGeminiProtein] = useState<string | number>("");
  const [geminiCarbs, setGeminiCarbs] = useState<string | number>("");
  const [geminiFat, setGeminiFat] = useState<string | number>("");

  const [aiProvider, setAiProvider] = useState<AiProvider>(() => {
    try {
      const saved = localStorage.getItem("calo_ai_provider") as AiProvider;
      if (saved && (saved === "gemini" || saved === "openai" || saved === "mistral")) {
        return saved;
      }
      if (localStorage.getItem("calo_openai_api_key") && !localStorage.getItem("calo_gemini_api_key")) return "openai";
      if (localStorage.getItem("calo_mistral_api_key") && !localStorage.getItem("calo_gemini_api_key")) return "mistral";
    } catch {}
    return DEFAULT_AI_PROVIDER;
  });

  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem("calo_gemini_api_key") || "");
  const [geminiModel, setGeminiModel] = useState<string>(() => {
    const saved = localStorage.getItem("calo_gemini_model");
    if (!saved || LEGACY_GEMINI_MODELS.has(saved)) return DEFAULT_GEMINI_MODEL;
    return saved;
  });
  const [geminiThinkingLevel, setGeminiThinkingLevel] = useState<GeminiThinkingLevel>(() => {
    const saved = localStorage.getItem("calo_gemini_thinking_level") as GeminiThinkingLevel;
    if (saved && ["minimal", "low", "medium", "high", "xhigh"].includes(saved)) return saved;
    return DEFAULT_GEMINI_THINKING_LEVEL;
  });

  const [openaiApiKey, setOpenAiApiKey] = useState(() => localStorage.getItem("calo_openai_api_key") || "");
  const [openaiModel, setOpenAiModel] = useState<string>(() => {
    return localStorage.getItem("calo_openai_model") || AI_PROVIDERS.openai.defaultModel;
  });

  const [mistralApiKey, setMistralApiKey] = useState(() => localStorage.getItem("calo_mistral_api_key") || "");
  const [mistralModel, setMistralModel] = useState<string>(() => {
    return localStorage.getItem("calo_mistral_model") || AI_PROVIDERS.mistral.defaultModel;
  });

  const [tempModalApiKey, setTempModalApiKey] = useState("");

  const getActiveApiKey = useCallback((prov: AiProvider = aiProvider): string => {
    if (prov === "openai") return openaiApiKey;
    if (prov === "mistral") return mistralApiKey;
    return geminiApiKey;
  }, [aiProvider, openaiApiKey, mistralApiKey, geminiApiKey]);

  const getActiveModel = useCallback((prov: AiProvider = aiProvider): string => {
    if (prov === "openai") return openaiModel || AI_PROVIDERS.openai.defaultModel;
    if (prov === "mistral") return mistralModel || AI_PROVIDERS.mistral.defaultModel;
    return geminiModel || AI_PROVIDERS.gemini.defaultModel;
  }, [aiProvider, openaiModel, mistralModel, geminiModel]);

  // ─── Mode Jour / Nuit (Dark Mode) conforme aux standards Web modernes ──────
  const [themeOverride, setThemeOverride] = useState<"light" | "dark" | null>(() => {
    try {
      const saved = localStorage.getItem("color-scheme");
      return saved === "light" || saved === "dark" ? saved : null;
    } catch {
      return null;
    }
  });
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)").matches : false
  );

  const isDarkMode = themeOverride ? themeOverride === "dark" : systemDark;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        setThemeOverride(e.newValue === "light" || e.newValue === "dark" ? e.newValue : null);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null;
    if (meta) {
      meta.content = themeOverride ?? "light dark";
    }
    document.documentElement.classList.toggle("dark", isDarkMode);
  }, [themeOverride, isDarkMode]);

  const toggleDarkMode = useCallback(() => {
    const target: "light" | "dark" = isDarkMode ? "light" : "dark";
    const sysCurrent: "light" | "dark" = systemDark ? "dark" : "light";
    try {
      if (target === sysCurrent) {
        localStorage.removeItem("color-scheme");
        setThemeOverride(null);
      } else {
        localStorage.setItem("color-scheme", target);
        setThemeOverride(target);
      }
    } catch {
      setThemeOverride(target === sysCurrent ? null : target);
    }
  }, [isDarkMode, systemDark]);

  const setExplicitTheme = useCallback((mode: "light" | "dark" | null) => {
    try {
      if (mode === null) {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", mode);
      }
    } catch {}
    setThemeOverride(mode);
  }, []);

  useEffect(() => {
    localStorage.setItem("calo_ai_provider", aiProvider);
  }, [aiProvider]);

  useEffect(() => {
    localStorage.setItem("calo_gemini_api_key", geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    localStorage.setItem("calo_gemini_model", geminiModel);
  }, [geminiModel]);

  useEffect(() => {
    localStorage.setItem("calo_gemini_thinking_level", geminiThinkingLevel);
  }, [geminiThinkingLevel]);

  useEffect(() => {
    localStorage.setItem("calo_openai_api_key", openaiApiKey);
  }, [openaiApiKey]);

  useEffect(() => {
    localStorage.setItem("calo_openai_model", openaiModel);
  }, [openaiModel]);

  useEffect(() => {
    localStorage.setItem("calo_mistral_api_key", mistralApiKey);
  }, [mistralApiKey]);

  useEffect(() => {
    localStorage.setItem("calo_mistral_model", mistralModel);
  }, [mistralModel]);

  const [tempWeightInput, setTempWeightInput] = useState<number | string>("");
  const [tempWeightDate, setTempWeightDate] = useState(format(new Date(), "yyyy-MM-dd"));

  const [startWeightInput, setStartWeightInput] = useState(() => String(profile.startWeight));
  useEffect(() => {
    const parsed = parseFloat(startWeightInput);
    if (!isNaN(parsed) && parsed !== profile.startWeight) {
      setStartWeightInput(String(profile.startWeight));
    } else if (isNaN(parsed) && startWeightInput !== "") {
      setStartWeightInput(String(profile.startWeight));
    }
  }, [profile.startWeight]);

  const [currentWeightInput, setCurrentWeightInput] = useState(() => String(profile.currentWeight));
  useEffect(() => {
    const parsed = parseFloat(currentWeightInput);
    if (!isNaN(parsed) && parsed !== profile.currentWeight) {
      setCurrentWeightInput(String(profile.currentWeight));
    } else if (isNaN(parsed) && currentWeightInput !== "") {
      setCurrentWeightInput(String(profile.currentWeight));
    }
  }, [profile.currentWeight]);

  const [goalWeightInput, setGoalWeightInput] = useState(() => String(profile.goalWeight));
  useEffect(() => {
    const parsed = parseFloat(goalWeightInput);
    if (!isNaN(parsed) && parsed !== profile.goalWeight) {
      setGoalWeightInput(String(profile.goalWeight));
    } else if (isNaN(parsed) && goalWeightInput !== "") {
      setGoalWeightInput(String(profile.goalWeight));
    }
  }, [profile.goalWeight]);

  // Historique du poids : { date: string, weight: number }[]
  const [weightHistory, setWeightHistory] = useState<{ date: string; weight: number }[]>(() => {
    try {
      const saved = localStorage.getItem("calo_weight_history_v1");
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  useEffect(() => {
    try {
      localStorage.setItem("calo_weight_history_v1", JSON.stringify(weightHistory));
    } catch (e) {
      console.error("Error saving weight history:", e);
    }
  }, [weightHistory]);

  const logWeight = (w: number, date?: string) => {
    const day = date ?? format(new Date(), "yyyy-MM-dd");
    setWeightHistory(prev => {
      const filtered = prev.filter(e => e.date !== day);
      return [...filtered, { date: day, weight: w }].sort((a, b) => a.date.localeCompare(b.date));
    });
    // Met à jour le poids actuel uniquement (startWeight reste intact)
    setProfile(prev => ({ ...prev, currentWeight: w }));
  };

  const handleGeminiAnalyze = async (base64Image: string) => {
    setIsGeminiLoading(true);
    setGeminiError(null);
    try {
      const optimizedBase64 = await compressAndResizeImage(base64Image, 1024, 1024);
      const activeKey = getActiveApiKey();
      const currentModel = getActiveModel();
      let result: AiFoodResult;

      if (activeKey) {
        result = await analyzeFoodImage({
          provider: aiProvider,
          apiKey: activeKey,
          model: currentModel,
          base64Image: optimizedBase64,
          thinkingLevel: aiProvider === "gemini" ? geminiThinkingLevel : undefined,
        });
      } else {
        // Fallback to Express backend if no local key is configured
        const response = await fetch("/api/food/analyze-image", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-ai-provider": aiProvider,
            "x-ai-model": currentModel,
            ...(aiProvider === "gemini" ? { "x-ai-thinking-level": geminiThinkingLevel } : {}),
          },
          body: JSON.stringify({
            image: optimizedBase64,
            model: currentModel,
            ...(aiProvider === "gemini" ? { thinkingLevel: geminiThinkingLevel } : {}),
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Erreur lors de l'analyse de l'image.");
        }
        result = data;
      }

      setGeminiName(result.name || "Aliment détecté");
      setGeminiWeight(result.estimatedWeight || 150);
      setGeminiKcal(result.kcalPer100g || 0);
      setGeminiProtein(result.proteinPer100g || 0);
      setGeminiCarbs(result.carbsPer100g || 0);
      setGeminiFat(result.fatPer100g || 0);
    } catch (error: any) {
      console.error(error);
      setGeminiError(error.message || "Une erreur est survenue lors de l'analyse de l'image.");
    } finally {
      setIsGeminiLoading(false);
    }
  };

  const [isAiTextEstimating, setIsAiTextEstimating] = useState(false);

  const handleGeminiTextEstimate = async (queryText: string) => {
    const cleanQuery = queryText.trim();
    if (!cleanQuery) return;
    const activeKey = getActiveApiKey();
    const currentModel = getActiveModel();

    if (!activeKey) {
      setIsSearchModalOpen(false);
      setIsScannerOpen(false);
      setTempModalApiKey("");
      setIsGeminiModalOpen(true);
      return;
    }

    setIsAiTextEstimating(true);
    try {
      let result: AiFoodResult | null = null;
      try {
        result = await analyzeFoodText({
          provider: aiProvider,
          apiKey: activeKey,
          model: currentModel,
          query: cleanQuery,
          thinkingLevel: aiProvider === "gemini" ? geminiThinkingLevel : undefined,
        });
      } catch (directErr) {
        // Fallback to Express backend proxy if direct call failed
        const res = await fetch("/api/food/analyze-text", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-ai-provider": aiProvider,
            "x-ai-api-key": activeKey,
            "x-ai-model": currentModel,
            ...(aiProvider === "gemini" ? { "x-ai-thinking-level": geminiThinkingLevel } : {}),
          },
          body: JSON.stringify({
            query: cleanQuery,
            model: currentModel,
            ...(aiProvider === "gemini" ? { thinkingLevel: geminiThinkingLevel } : {}),
          }),
        });
        if (res.ok) {
          result = await res.json();
        } else {
          throw directErr;
        }
      }

      if (result) {
        const providerName = AI_PROVIDERS[aiProvider].shortName;
        const aiProduct: UnifiedProduct = {
          id: `ai-${Date.now()}`,
          name: result.name || cleanQuery,
          brand: `Estimé par ${providerName} (${currentModel})`,
          kcalPer100g: Math.round(Number(result.kcalPer100g) || 0),
          proteinsPer100g: Math.round((Number(result.proteinPer100g) || 0) * 10) / 10,
          carbsPer100g: Math.round((Number(result.carbsPer100g) || 0) * 10) / 10,
          fatPer100g: Math.round((Number(result.fatPer100g) || 0) * 10) / 10,
          source: "IA",
          servingQuantity: Math.round(Number(result.estimatedWeight) || 150),
        };
        setScannedProduct(aiProduct);
        setTempQuantity(aiProduct.servingQuantity || 150);
        setIsSearchModalOpen(false);
        setIsScannerOpen(false);
        setIsProductModalOpen(true);
      }
    } catch (err: any) {
      console.error(`Erreur estimation texte ${aiProvider}:`, err);
      alert(err?.message || "Erreur lors de l'estimation par l'IA.");
    } finally {
      setIsAiTextEstimating(false);
    }
  };

  const handleResetGemini = () => {
    setGeminiImage(null);
    setGeminiName("");
    setGeminiWeight("");
    setGeminiKcal("");
    setGeminiProtein("");
    setGeminiCarbs("");
    setGeminiFat("");
    setGeminiError(null);
    setIsGeminiLoading(false);
  };

  const handleGeminiFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      setGeminiImage(base64);
      handleGeminiAnalyze(base64);
    };
    reader.readAsDataURL(file);
  };


  const handleGeminiSave = () => {
    const w = parseFloat(String(geminiWeight));
    const k = parseFloat(String(geminiKcal));
    const p = parseFloat(String(geminiProtein));
    const c = parseFloat(String(geminiCarbs));
    const f = parseFloat(String(geminiFat));

    if (!geminiName.trim() || isNaN(w) || w <= 0 || isNaN(k)) {
      return;
    }

    const newProduct: LoggedProduct = {
      id: Math.random().toString(36).substring(2, 9),
      name: geminiName,
      kcalPer100g: k,
      proteinPer100g: isNaN(p) ? 0 : p,
      carbsPer100g: isNaN(c) ? 0 : c,
      fatPer100g: isNaN(f) ? 0 : f,
      quantityGrams: w
    };

    // Add to selected meal
    setMealsByDate(prev => {
      const currentMeals = prev[dateKey] ? [...prev[dateKey]] : [
        { title: "Petit-déj", icon: "Croissant", color: "text-orange-500", bg: "bg-orange-50", products: [] },
        { title: "Déjeuner", icon: "Sun", color: "text-yellow-500", bg: "bg-yellow-50", products: [] },
        { title: "Dîner", icon: "Moon", color: "text-indigo-500", bg: "bg-indigo-50", products: [] },
        { title: "En-cas", icon: "Apple", color: "text-red-500", bg: "bg-red-50", products: [] }
      ];

      const targetMeal = { ...currentMeals[geminiSelectedMealIndex] };
      targetMeal.products = [newProduct, ...targetMeal.products];
      
      const newMeals = [...currentMeals];
      newMeals[geminiSelectedMealIndex] = targetMeal;

      return {
        ...prev,
        [dateKey]: newMeals
      };
    });

    // Also add to product history for easy logging in future
    setProductHistory(prev => {
      const filtered = prev.filter(item => item.name !== newProduct.name);
      return [newProduct, ...filtered].slice(0, 200);
    });

    // Reset state & close modal
    setIsGeminiModalOpen(false);
    setGeminiImage(null);
    setGeminiName("");
    setGeminiWeight("");
    setGeminiKcal("");
    setGeminiProtein("");
    setGeminiCarbs("");
    setGeminiFat("");
    setGeminiError(null);
  };
  const [tempActivityName, setTempActivityName] = useState("");
  const [tempActivityKcal, setTempActivityKcal] = useState(0);
  const [activeMealIndex, setActiveMealIndex] = useState<number | null>(null);
  const [productHistory, setProductHistory] = useState<LoggedProduct[]>(() => {
    try {
      const saved = localStorage.getItem("calo_history_v2");
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];

      const cleanHistory: LoggedProduct[] = [];
      const seenNames = new Set<string>();

      parsed.forEach((product: any) => {
        if (!product || typeof product !== "object") return;
        const name = (product.name || "Produit inconnu").trim();
        if (seenNames.has(name)) return;
        seenNames.add(name);

        cleanHistory.push({
          id: product.id || Math.random().toString(36).substring(2, 9),
          name: name,
          kcalPer100g: isNaN(Number(product.kcalPer100g)) ? 0 : Number(product.kcalPer100g),
          proteinPer100g: isNaN(Number(product.proteinPer100g)) ? 0 : Number(product.proteinPer100g),
          carbsPer100g: isNaN(Number(product.carbsPer100g)) ? 0 : Number(product.carbsPer100g),
          fatPer100g: isNaN(Number(product.fatPer100g)) ? 0 : Number(product.fatPer100g),
          quantityGrams: isNaN(Number(product.quantityGrams)) ? 100 : Number(product.quantityGrams),
          imageUrl: product.imageUrl || "",
          ingredients: product.ingredients
        });
      });

      return cleanHistory.slice(0, 200);
    } catch (e) {
      console.error("Error parsing history:", e);
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("calo_history_v2", JSON.stringify(productHistory));
    } catch (e) {
      console.error("Error saving product history:", e);
    }
  }, [productHistory]);

  const [scannedProduct, setScannedProduct] = useState<UnifiedProduct | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [tempName, setTempName] = useState("");
  const [tempQuantity, setTempQuantity] = useState<number | string>(100);
  const [tempKcal, setTempKcal] = useState<number | string>(0);
  const [tempProtein, setTempProtein] = useState<number | string>(0);
  const [tempCarbs, setTempCarbs] = useState<number | string>(0);
  const [tempFat, setTempFat] = useState<number | string>(0);
  const [tempIngredients, setTempIngredients] = useState<{ id: string; name: string; kcalPer100g: number; proteinPer100g: number; carbsPer100g: number; fatPer100g: number; quantity: number; imageUrl?: string }[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<UnifiedProduct[]>([]);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [quickSearchInput, setQuickSearchInput] = useState("");
  const [lastSearchQuery, setLastSearchQuery] = useState("");
  const [searchSourceFilter, setSearchSourceFilter] = useState<"ALL" | "CIQUAL" | "OFF">("ALL");
  const [showUpdateAvailable, setShowUpdateAvailable] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"synced" | "saving" | "offline">("synced");
  const isInitialSyncDone = useRef(false);

  const stateRef = useRef({
    profile,
    mealsByDate,
    activitiesByDate,
    favorites,
    productHistory,
    weightHistory,
    geminiApiKey,
    geminiModel,
  });

  useEffect(() => {
    stateRef.current = {
      profile,
      mealsByDate,
      activitiesByDate,
      favorites,
      productHistory,
      weightHistory,
      geminiApiKey,
      geminiModel,
    };
  });

  // Sync to Mac Mini M1 Server
  const saveToServer = useCallback(async (customPayload?: any) => {
    try {
      setSyncStatus("saving");
      const payload = customPayload || stateRef.current;
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSyncStatus("synced");
      } else {
        setSyncStatus("offline");
      }
    } catch {
      setSyncStatus("offline");
    }
  }, []);

  // Initial load from server on mount
  useEffect(() => {
    async function loadServerData() {
      try {
        const res = await fetch("/api/sync");
        if (res.ok) {
          const data = await res.json();
          if (data && data.exists !== false) {
            if (data.profile) setProfile(data.profile);
            if (data.mealsByDate) setMealsByDate(data.mealsByDate);
            if (data.activitiesByDate) setActivitiesByDate(data.activitiesByDate);
            if (data.favorites) setFavorites(data.favorites);
            if (data.productHistory) setProductHistory(data.productHistory);
            if (data.weightHistory) setWeightHistory(data.weightHistory);
            if (data.geminiApiKey) setGeminiApiKey(data.geminiApiKey);
            if (data.geminiModel && !LEGACY_GEMINI_MODELS.has(data.geminiModel)) {
              setGeminiModel(data.geminiModel);
            } else {
              setGeminiModel(DEFAULT_GEMINI_MODEL);
            }
            setSyncStatus("synced");
          } else {
            saveToServer();
          }
        } else {
          setSyncStatus("offline");
        }
      } catch (err) {
        console.warn("Server sync unreachable:", err);
        setSyncStatus("offline");
      } finally {
        isInitialSyncDone.current = true;
      }
    }
    loadServerData();
  }, [saveToServer]);

  // Auto-sync debounced on state changes
  useEffect(() => {
    if (!isInitialSyncDone.current) return;
    const timer = setTimeout(() => {
      saveToServer();
    }, 1200);
    return () => clearTimeout(timer);
  }, [profile, mealsByDate, activitiesByDate, favorites, productHistory, weightHistory, geminiApiKey, geminiModel, saveToServer]);

  useEffect(() => {
    const handler = () => setShowUpdateAvailable(true);
    window.addEventListener('pwa-update-available', handler);
    return () => window.removeEventListener('pwa-update-available', handler);
  }, []);

  // Chauffe la connexion vers OFF dès le montage — évite le cold-start au premier scan
  useEffect(() => {
    fetch('https://fr.openfoodfacts.org/api/v2/search?search_terms=a&json=1&page_size=1')
      .catch(() => {});
    fetch('https://world.openfoodfacts.org/api/v2/search?search_terms=a&json=1&page_size=1')
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (scannedProduct) {
      setTempName(scannedProduct.name || "");
      setTempKcal(scannedProduct.kcalPer100g || 0);
      setTempProtein(scannedProduct.proteinsPer100g || 0);
      setTempCarbs(scannedProduct.carbsPer100g || 0);
      setTempFat(scannedProduct.fatPer100g || 0);
      setTempIngredients((scannedProduct as any).ingredients ? [...(scannedProduct as any).ingredients] : []);
    }
  }, [scannedProduct]);

  // ─── Filtered history ─────────────────────────────────────────────────────
  const filteredHistory = useMemo(() => {
    let items = historyTab === "favorites"
      ? favorites
      : productHistory;
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      items = items.filter(p => p.name.toLowerCase().includes(q));
    }
    return items;
  }, [productHistory, favorites, historyTab, historySearch]);

  // ─── Filtered history for Recipe ingredients ──────────────────────────────
  const recipeFilteredHistory = useMemo(() => {
    let items = recipeSearchTab === "favorites" ? favorites : productHistory;
    if (recipeSearchQuery.trim()) {
      const q = recipeSearchQuery.toLowerCase();
      items = items.filter(p => p.name.toLowerCase().includes(q));
    }
    return items;
  }, [productHistory, favorites, recipeSearchTab, recipeSearchQuery]);

  const savedRecipes = useMemo(() => {
    const recipesMap = new Map<string, LoggedProduct>();
    [...favorites, ...productHistory].forEach(product => {
      const isRecipe = !!product.ingredients || product.name.startsWith("[Recette]");
      if (isRecipe && !recipesMap.has(product.name)) {
        recipesMap.set(product.name, product);
      }
    });
    return Array.from(recipesMap.values());
  }, [favorites, productHistory]);

  const addIngredientToRecipe = (product: LoggedProduct) => {
    setRecipeIngredients(prev => {
      const exists = prev.find(i => i.product.name === product.name);
      if (exists) return prev;
      return [...prev, {
        id: Math.random().toString(36).substring(2, 9),
        product,
        quantity: 100
      }];
    });
  };

  const removeIngredientFromRecipe = (id: string) => {
    setRecipeIngredients(prev => prev.filter(i => i.id !== id));
  };

  const updateIngredientQuantity = (id: string, qty: number) => {
    setRecipeIngredients(prev => prev.map(i => i.id === id ? { ...i, quantity: isNaN(qty) ? 0 : qty } : i));
  };

  const recalculateMacrosFromIngredients = (ingredientsList: typeof tempIngredients) => {
    const totalWeight = ingredientsList.reduce((sum, i) => sum + i.quantity, 0);
    if (totalWeight === 0) {
      setTempQuantity(100);
      setTempKcal(0);
      setTempProtein(0);
      setTempCarbs(0);
      setTempFat(0);
      return;
    }
    
    let totalKcal = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    ingredientsList.forEach(i => {
      const factor = i.quantity / 100;
      totalKcal += (i.kcalPer100g || 0) * factor;
      totalProtein += (i.proteinPer100g || 0) * factor;
      totalCarbs += (i.carbsPer100g || 0) * factor;
      totalFat += (i.fatPer100g || 0) * factor;
    });

    const kcalPer100g = Math.round((totalKcal / totalWeight) * 100);
    const proteinPer100g = Number(((totalProtein / totalWeight) * 100).toFixed(1));
    const carbsPer100g = Number(((totalCarbs / totalWeight) * 100).toFixed(1));
    const fatPer100g = Number(((totalFat / totalWeight) * 100).toFixed(1));

    setTempQuantity(Math.round(totalWeight));
    setTempKcal(kcalPer100g);
    setTempProtein(proteinPer100g);
    setTempCarbs(carbsPer100g);
    setTempFat(fatPer100g);
  };

  const updateTempIngredientQuantity = (id: string, qty: number) => {
    const safeQty = isNaN(qty) ? 0 : qty;
    setTempIngredients(prev => {
      const updated = prev.map(i => i.id === id ? { ...i, quantity: safeQty } : i);
      recalculateMacrosFromIngredients(updated);
      return updated;
    });
  };

  const removeTempIngredient = (id: string) => {
    setTempIngredients(prev => {
      const updated = prev.filter(i => i.id !== id);
      recalculateMacrosFromIngredients(updated);
      return updated;
    });
  };

  const handleSaveRecipe = () => {
    if (!recipeName.trim() || recipeIngredients.length === 0) return;

    const totalWeight = recipeIngredients.reduce((sum, i) => sum + i.quantity, 0);
    if (totalWeight <= 0) return;

    let totalKcal = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    recipeIngredients.forEach(i => {
      const factor = i.quantity / 100;
      totalKcal += (i.product.kcalPer100g || 0) * factor;
      totalProtein += (i.product.proteinPer100g || 0) * factor;
      totalCarbs += (i.product.carbsPer100g || 0) * factor;
      totalFat += (i.product.fatPer100g || 0) * factor;
    });

    const kcalPer100g = Math.round((totalKcal / totalWeight) * 100);
    const proteinPer100g = Number(((totalProtein / totalWeight) * 100).toFixed(1));
    const carbsPer100g = Number(((totalCarbs / totalWeight) * 100).toFixed(1));
    const fatPer100g = Number(((totalFat / totalWeight) * 100).toFixed(1));

    const ingredientsData = recipeIngredients.map(i => ({
      id: i.id,
      name: i.product.name,
      kcalPer100g: i.product.kcalPer100g,
      proteinPer100g: i.product.proteinPer100g,
      carbsPer100g: i.product.carbsPer100g,
      fatPer100g: i.product.fatPer100g,
      quantity: i.quantity,
      imageUrl: i.product.imageUrl
    }));

    const newRecipeProduct: LoggedProduct = {
      id: editingRecipeId || `recipe-${Math.random().toString(36).substring(2, 9)}`,
      name: recipeName.trim().startsWith("[Recette]") ? recipeName.trim() : `[Recette] ${recipeName.trim()}`,
      kcalPer100g,
      proteinPer100g,
      carbsPer100g,
      fatPer100g,
      quantityGrams: Math.round(totalWeight),
      imageUrl: recipeImageUrl || "",
      ingredients: ingredientsData
    };

    setProductHistory(prev => {
      const filtered = prev.filter(p => p.id !== newRecipeProduct.id && p.name !== newRecipeProduct.name);
      return [newRecipeProduct, ...filtered].slice(0, 200);
    });

    setFavorites(prev => {
      const isAlreadyFav = prev.some(p => p.id === newRecipeProduct.id || p.name === newRecipeProduct.name);
      const filtered = prev.filter(p => p.id !== newRecipeProduct.id && p.name !== newRecipeProduct.name);
      // On la remet en favori si elle y était déjà, ou on la rajoute d'office si c'était une création de recette
      if (isAlreadyFav || !editingRecipeId) {
        return [newRecipeProduct, ...filtered];
      }
      return filtered;
    });

    if (reopenProductModalAfterRecipeSave) {
      setScannedProduct({
        id: newRecipeProduct.id,
        name: newRecipeProduct.name,
        kcalPer100g: newRecipeProduct.kcalPer100g,
        proteinsPer100g: newRecipeProduct.proteinPer100g,
        carbsPer100g: newRecipeProduct.carbsPer100g,
        fatPer100g: newRecipeProduct.fatPer100g,
        imageUrl: newRecipeProduct.imageUrl,
        source: 'OFF',
        servingQuantity: newRecipeProduct.quantityGrams || 100,
        ingredients: newRecipeProduct.ingredients
      } as any);
      setTempName(newRecipeProduct.name);
      setTempKcal(newRecipeProduct.kcalPer100g);
      setTempProtein(newRecipeProduct.proteinPer100g);
      setTempCarbs(newRecipeProduct.carbsPer100g);
      setTempFat(newRecipeProduct.fatPer100g);
      setTempQuantity(newRecipeProduct.quantityGrams);

      setIsProductModalOpen(true);
      setReopenProductModalAfterRecipeSave(false);
    }

    setIsRecipeModalOpen(false);
    setRecipeName("");
    setRecipeIngredients([]);
    setRecipeImageUrl("");
    setEditingRecipeId(null);
  };

  const openRecipeForEdit = (recipe: LoggedProduct) => {
    setEditingRecipeId(recipe.id);
    setRecipeName(recipe.name.replace(/^\[Recette\]\s*/, ""));
    setRecipeImageUrl(recipe.imageUrl || "");
    
    if (recipe.ingredients) {
      const ingredientsState = recipe.ingredients.map(i => ({
        id: i.id,
        quantity: i.quantity,
        product: {
          id: i.id,
          name: i.name,
          kcalPer100g: i.kcalPer100g,
          proteinPer100g: i.proteinPer100g,
          carbsPer100g: i.carbsPer100g,
          fatPer100g: i.fatPer100g,
          quantityGrams: i.quantity,
          imageUrl: i.imageUrl
        }
      }));
      setRecipeIngredients(ingredientsState);
    } else {
      setRecipeIngredients([]);
    }
    
    setIsRecipeModalOpen(true);
  };

  const deleteRecipe = (recipeName: string) => {
    const cleanName = recipeName.replace(/^\[Recette\]\s*/, "");
    if (window.confirm(`Voulez-vous vraiment supprimer la recette "${cleanName}" ?`)) {
      setProductHistory(prev => prev.filter(p => p.name !== recipeName));
      setFavorites(prev => prev.filter(p => p.name !== recipeName));
    }
  };

  // ─── Totals ───────────────────────────────────────────────────────────────
  const totals = useMemo(() => {
    return meals.reduce((acc, meal) => {
      const mealTotals = meal.products.reduce((mAcc, p) => {
        const factor = (p.quantityGrams || 0) / 100;
        return {
          kcal: mAcc.kcal + (p.kcalPer100g || 0) * factor,
          protein: mAcc.protein + (p.proteinPer100g || 0) * factor,
          carbs: mAcc.carbs + (p.carbsPer100g || 0) * factor,
          fat: mAcc.fat + (p.fatPer100g || 0) * factor,
        };
      }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
      return {
        kcal: acc.kcal + mealTotals.kcal,
        protein: acc.protein + mealTotals.protein,
        carbs: acc.carbs + mealTotals.carbs,
        fat: acc.fat + mealTotals.fat,
      };
    }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  }, [meals]);

  const totalBurned = useMemo(() => {
    return activities.reduce((acc, act) => acc + act.calories, 0);
  }, [activities]);

  const remaining = profile.calorieGoal - totals.kcal + totalBurned;
  const progress = Math.min((totals.kcal / (profile.calorieGoal + totalBurned)) * 100, 100);

  // ─── Scan & Search handler ────────────────────────────────────────────────
  const handleScanSuccess = useCallback(async (input: string) => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setIsLoading(true);
    setTempName(trimmed);
    setLastSearchQuery(trimmed);
    setSearchSourceFilter("ALL");
    const isBarcode = /^\d{6,14}$/.test(trimmed);

    try {
      const result = await fetchNutritionData(trimmed);
      if (result.products && result.products.length > 0) {
        if (isBarcode && result.products.length === 1) {
          setScannedProduct(result.products[0]);
          setIsScannerOpen(false);
          setIsSearchModalOpen(false);
          setIsProductModalOpen(true);
          setTempQuantity(result.products[0].servingQuantity || 100);
        } else {
          setSearchResults(result.products);
          setIsScannerOpen(false);
          setIsSearchModalOpen(true);
        }
      } else {
        setSearchResults([]);
        setIsScannerOpen(false);
        setIsSearchModalOpen(true);
      }
    } catch (error) {
      console.error("Erreur technique de recherche:", error);
      setSearchResults([]);
      setIsScannerOpen(false);
      setIsSearchModalOpen(true);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading]);

  // ─── Open product modal from history item ─────────────────────────────────
  const openProductFromHistory = useCallback((product: LoggedProduct, mealIdx?: number) => {
    setScannedProduct({
      id: product.id,
      name: product.name,
      kcalPer100g: product.kcalPer100g,
      proteinsPer100g: product.proteinPer100g,
      carbsPer100g: product.carbsPer100g,
      fatPer100g: product.fatPer100g,
      imageUrl: product.imageUrl,
      source: 'OFF',
      servingQuantity: product.quantityGrams || 100,
      ingredients: product.ingredients
    } as any);
    setTempQuantity(product.quantityGrams || 100);
    setActiveMealIndex(mealIdx !== undefined ? mealIdx : null);
    setIsProductModalOpen(true);
  }, []);

  // ─── Add product to meal ──────────────────────────────────────────────────
  const addProductToMeal = () => {
    if (scannedProduct && activeMealIndex !== null) {
      const newProduct: LoggedProduct = {
        id: Math.random().toString(36).substr(2, 9),
        name: tempName || scannedProduct.name || "Produit inconnu",
        kcalPer100g: Number(tempKcal) || 0,
        proteinPer100g: Number(tempProtein) || 0,
        carbsPer100g: Number(tempCarbs) || 0,
        fatPer100g: Number(tempFat) || 0,
        quantityGrams: Number(tempQuantity) || 0,
        imageUrl: scannedProduct.imageUrl,
        ingredients: tempIngredients.length > 0 ? tempIngredients : (scannedProduct as any).ingredients
      };
      const updatedMeals = [...meals];
      updatedMeals[activeMealIndex].products.push(newProduct);
      setMeals(updatedMeals);
      setProductHistory(prev => {
        const filtered = prev.filter(p => p.name !== newProduct.name);
        return [newProduct, ...filtered].slice(0, 200);
      });
      setIsProductModalOpen(false);
      setScannedProduct(null);
    }
  };

  const addToHistoryOnly = () => {
    if (scannedProduct) {
      const newProduct: LoggedProduct = {
        id: Math.random().toString(36).substr(2, 9),
        name: tempName || scannedProduct.name || "Produit inconnu",
        kcalPer100g: Number(tempKcal) || 0,
        proteinPer100g: Number(tempProtein) || 0,
        carbsPer100g: Number(tempCarbs) || 0,
        fatPer100g: Number(tempFat) || 0,
        quantityGrams: Number(tempQuantity) || 0,
        imageUrl: scannedProduct.imageUrl,
        ingredients: (scannedProduct as any).ingredients
      };
      setProductHistory(prev => {
        const filtered = prev.filter(p => p.name !== newProduct.name);
        return [newProduct, ...filtered].slice(0, 200);
      });
      setIsProductModalOpen(false);
      setScannedProduct(null);
    }
  };

  const addHistoryProductToMeal = (product: LoggedProduct) => {
    if (activeMealIndex !== null) {
      const newProduct = { ...product, id: Math.random().toString(36).substr(2, 9) };
      const updatedMeals = [...meals];
      updatedMeals[activeMealIndex].products.push(newProduct);
      setMeals(updatedMeals);
      setIsScannerOpen(false);
    } else {
      // Pas de repas sélectionné → ouvrir le modal produit pour choisir
      openProductFromHistory(product);
      setIsScannerOpen(false);
    }
  };

  const removeFromHistory = (productId: string) => {
    setProductHistory(prev => prev.filter(p => p.id !== productId));
  };

  const addActivity = () => {
    if (tempActivityName && tempActivityKcal > 0) {
      const newActivity: Activity = {
        id: Math.random().toString(36).substr(2, 9),
        name: tempActivityName,
        calories: tempActivityKcal
      };
      setActivities([...activities, newActivity]);
      setIsActivityModalOpen(false);
      setTempActivityName("");
      setTempActivityKcal(0);
    }
  };

  const updateProductDetail = (mealIndex: number, productId: string, field: keyof LoggedProduct, value: any) => {
    const updatedMeals = [...meals];
    const product = updatedMeals[mealIndex].products.find(p => p.id === productId);
    if (product) {
      (product as any)[field] = value;
      setMeals(updatedMeals);
    }
  };

  const removeProduct = (mealIndex: number, productId: string) => {
    const updatedMeals = [...meals];
    updatedMeals[mealIndex].products = updatedMeals[mealIndex].products.filter(p => p.id !== productId);
    setMeals(updatedMeals);
  };

  const [selectedMealForView, setSelectedMealForView] = useState<number | null>(null);
  const [mealHistorySearch, setMealHistorySearch] = useState("");
  const [mealHistoryTab, setMealHistoryTab] = useState<"recent" | "favorites">("recent");
  const searchScrollRef = useRef<HTMLDivElement>(null);
  const scannerScrollRef = useRef<HTMLDivElement>(null);
  const mealScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSearchModalOpen) return;
    const timer = setTimeout(() => {
      if (searchScrollRef.current) {
        searchScrollRef.current.scrollTop = 1;
        searchScrollRef.current.scrollTop = 0;
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [isSearchModalOpen]);

  useEffect(() => {
    if (!isScannerOpen) return;
    const timer = setTimeout(() => {
      if (scannerScrollRef.current) {
        scannerScrollRef.current.scrollTop = 1;
        scannerScrollRef.current.scrollTop = 0;
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [isScannerOpen]);

  useEffect(() => {
    if (selectedMealForView === null) return;
    const timer = setTimeout(() => {
      if (mealScrollRef.current) {
        mealScrollRef.current.scrollTop = 1;
        mealScrollRef.current.scrollTop = 0;
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [selectedMealForView]);

  // ─── Export / Import ──────────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    const KEYS = ["calo_profile_v2", "calo_meals_v2", "calo_activities_v2", "calo_history_v2", "calo_favorites_v2"];
    const backup: Record<string, any> = { exportedAt: new Date().toISOString(), version: 2 };
    KEYS.forEach((k) => {
      try { backup[k] = JSON.parse(localStorage.getItem(k) || "null"); } catch { backup[k] = null; }
    });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `calotrack-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const backup = JSON.parse(ev.target?.result as string);
        if (!backup || typeof backup !== "object") throw new Error("Fichier invalide");

        const extractedProfile = backup.calo_profile_v2 || backup.profile || null;
        const extractedMeals = backup.calo_meals_v2 || backup.mealsByDate || backup.meals || null;
        const extractedActivities = backup.calo_activities_v2 || backup.activitiesByDate || backup.activities || null;
        const extractedHistory = backup.calo_history_v2 || backup.productHistory || backup.history || null;
        const extractedFavorites = backup.calo_favorites_v2 || backup.favorites || null;
        const extractedWeights = backup.calo_weight_history_v1 || backup.weightHistory || null;

        if (extractedProfile) localStorage.setItem("calo_profile_v2", JSON.stringify(extractedProfile));
        if (extractedMeals) localStorage.setItem("calo_meals_v2", JSON.stringify(extractedMeals));
        if (extractedActivities) localStorage.setItem("calo_activities_v2", JSON.stringify(extractedActivities));
        if (extractedHistory) localStorage.setItem("calo_history_v2", JSON.stringify(extractedHistory));
        if (extractedFavorites) localStorage.setItem("calo_favorites_v2", JSON.stringify(extractedFavorites));
        if (extractedWeights) localStorage.setItem("calo_weight_history_v1", JSON.stringify(extractedWeights));

        // Envoi direct au serveur sur le Mac Mini M1
        const serverPayload = {
          profile: extractedProfile || profile,
          mealsByDate: extractedMeals || mealsByDate,
          activitiesByDate: extractedActivities || activitiesByDate,
          favorites: extractedFavorites || favorites,
          productHistory: extractedHistory || productHistory,
          weightHistory: extractedWeights || weightHistory,
          geminiApiKey,
          geminiModel,
        };

        await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(serverPayload),
        }).catch(err => console.warn("Sync to Mac error:", err));

        window.location.reload();
      } catch (err) {
        console.error("Import error:", err);
        alert("Fichier de sauvegarde invalide ou corrompu.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }, [profile, mealsByDate, activitiesByDate, favorites, productHistory, weightHistory, geminiApiKey, geminiModel]);

  // ─── History item card (réutilisé dans 2 dialogs) ────────────────────────
  const HistoryItem = ({ product, onOpen, showMealButtons = false, mealIdx }: {
    product: LoggedProduct;
    onOpen: () => void;
    showMealButtons?: boolean;
    mealIdx?: number;
  }) => {
    const isFav = favorites.some(p => p.name === product.name);
    const isRecipe = !!product.ingredients || product.name.startsWith("[Recette]");
    return (
      <div className={cn(
        "flex items-center gap-2 p-2.5 rounded-2xl border group transition-colors",
        isRecipe
          ? "bg-pink-50/40 border-pink-100/50 hover:bg-pink-50/70"
          : "bg-slate-50 border-slate-100"
      )}>
        {/* Clickable main area */}
        <button className="flex items-center gap-2.5 flex-1 min-w-0 text-left" onClick={onOpen}>
          <div className="w-11 h-11 rounded-xl bg-white flex-shrink-0 overflow-hidden flex items-center justify-center border border-slate-100 shadow-sm">
            {product.imageUrl ? (
              <img src={product.imageUrl} alt="" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
            ) : isRecipe ? (
              <ChefHat className="w-5 h-5 text-pink-500 animate-pulse" />
            ) : (
              <Apple className="w-5 h-5 text-slate-300" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-700 truncate group-hover:text-orange-600 transition-colors">{product.name}</p>
            <p className="text-[10px] text-slate-400 font-medium">
              {product.kcalPer100g} kcal/100g · {product.quantityGrams}g
            </p>
          </div>
        </button>
        {/* Meal quick-add buttons (visible in scanner dialog) */}
        {showMealButtons && (
          <div className="flex gap-1">
            {meals.map((meal, idx) => {
              const Icon = ICON_MAP[meal.icon] || Apple;
              return (
                <Button
                  key={idx}
                  size="icon"
                  variant="secondary"
                  className="w-7 h-7 rounded-lg bg-white hover:bg-orange-500 hover:text-white transition-colors"
                  onClick={() => {
                    const newP = { ...product, id: Math.random().toString(36).substr(2, 9) };
                    const updatedMeals = [...meals];
                    updatedMeals[idx].products.push(newP);
                    setMeals(updatedMeals);
                  }}
                >
                  <Icon className="w-3 h-3" />
                </Button>
              );
            })}
          </div>
        )}
        {/* Star */}
        <button
          onClick={() => toggleFavorite(product)}
          className="p-1.5 rounded-xl hover:bg-yellow-50 transition-colors flex-shrink-0"
        >
          <Star
            className={cn(
              "w-4 h-4 transition-colors",
              isFav ? "fill-yellow-400 text-yellow-400" : "text-yellow-300 hover:text-yellow-400 hover:fill-yellow-400"
            )}
          />
        </button>
        {/* Delete */}
        <button
          onClick={() => removeFromHistory(product.id)}
          className="p-1.5 rounded-xl hover:bg-red-50 text-slate-300 hover:text-red-400 transition-colors flex-shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-28 transition-colors duration-200">
      <AnimatePresence>
        {showUpdateAvailable && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className="fixed top-0 left-0 right-0 z-[100] p-4 flex justify-center pointer-events-none"
          >
            <div className="bg-indigo-600 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-4 pointer-events-auto border border-indigo-400/30 backdrop-blur-sm">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                <span className="text-sm font-bold">Mise à jour disponible</span>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  navigator.serviceWorker.getRegistration().then(reg => {
                    if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                    else window.location.reload();
                  });
                }}
                className="bg-white text-indigo-600 hover:bg-indigo-50 rounded-full h-8 px-4 font-bold text-xs flex items-center gap-2 border-none shadow-sm"
              >
                <RefreshCw className="w-3 h-3" />
                Recharger
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header ergonomique repensé */}
      <header className="px-5 pt-5 pb-3.5 bg-white/90 backdrop-blur-md border-b border-slate-100 sticky top-0 z-40 shadow-2xs transition-colors">
        <div className="max-w-md mx-auto flex flex-col gap-3">
          <div className="w-full flex justify-between items-center">
            {/* Marque + Statut Synchronisation */}
            <div
              onClick={() => setView("dashboard")}
              className="flex items-center gap-2.5 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white shadow-md shadow-orange-500/20 group-hover:scale-105 transition-transform">
                <Flame className="w-5 h-5 fill-white/20" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-black tracking-tight text-slate-900 leading-none">
                    CaloTrack
                  </h1>
                  {syncStatus === "synced" && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      Mac M1
                    </span>
                  )}
                  {syncStatus === "saving" && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
                      Sync...
                    </span>
                  )}
                  {syncStatus === "offline" && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-500 bg-slate-500/10 px-2 py-0.5 rounded-full border border-slate-500/20">
                      Local
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                  {view === "dashboard" ? "Suivi nutritionnel intelligent" : "Profil, IA & Paramètres"}
                </p>
              </div>
            </div>

            {/* Actions rapides Header : Bascule Jour / Nuit */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleDarkMode}
                title={isDarkMode ? "Passer en mode Jour (Clair)" : "Passer en mode Nuit (Sombre)"}
                aria-label={isDarkMode ? "Passer en mode Jour" : "Passer en mode Nuit"}
                className={cn(
                  "h-10 px-3.5 rounded-2xl border text-xs font-extrabold flex items-center gap-1.5 transition-all active:scale-95",
                  isDarkMode
                    ? "bg-indigo-500/15 border-indigo-400/30 text-indigo-300 hover:bg-indigo-500/25"
                    : "bg-amber-50 border-amber-200/80 text-amber-700 hover:bg-amber-100/80"
                )}
              >
                {isDarkMode ? (
                  <>
                    <Moon className="w-4 h-4 text-indigo-400 fill-indigo-400/20" />
                    <span>Nuit</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-4 h-4 text-amber-500 fill-amber-500/20" />
                    <span>Jour</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Barre de navigation de date (uniquement sur le Journal) */}
          {view === "dashboard" && (
            <div className="flex items-center justify-between bg-slate-50 px-2 py-1 rounded-2xl border border-slate-100">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-xl text-slate-400 hover:text-orange-500 hover:bg-orange-500/10 transition-all"
                onClick={() => setCurrentDate(subDays(currentDate, 1))}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <div className="flex items-center gap-2">
                <button
                  className="text-xs font-extrabold text-slate-700 hover:text-orange-600 transition-colors flex items-center gap-1.5 px-2.5 py-1 rounded-xl"
                  onClick={() => setIsDatePickerOpen(true)}
                >
                  <CalendarIcon className="w-3.5 h-3.5 text-orange-500" />
                  <span className="capitalize">
                    {isSameDay(currentDate, new Date())
                      ? `Aujourd'hui · ${format(currentDate, "d MMM", { locale: fr })}`
                      : format(currentDate, "EEEE d MMMM yyyy", { locale: fr })}
                  </span>
                </button>
                {!isSameDay(currentDate, new Date()) && (
                  <button
                    type="button"
                    onClick={() => setCurrentDate(new Date())}
                    className="text-[10px] font-bold bg-orange-500/15 text-orange-600 px-2 py-0.5 rounded-lg hover:bg-orange-500/25 transition-colors"
                  >
                    Aujourd'hui
                  </button>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-xl text-slate-400 hover:text-orange-500 hover:bg-orange-500/10 transition-all"
                onClick={() => setCurrentDate(addDays(currentDate, 1))}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      </header>

      <AnimatePresence mode="wait">
        {view === "dashboard" ? (
          <motion.main
            key="dashboard"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="px-6 space-y-6 max-w-md mx-auto mt-6"
          >
            {/* Daily Summary Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <Card className="bg-gradient-to-br from-white via-white to-indigo-50/50 border-none shadow-xl rounded-[2.5rem] overflow-hidden relative">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-indigo-100/50 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-orange-100/30 rounded-full blur-3xl pointer-events-none" />
                <CardContent className="p-7 space-y-6 relative z-10">

                  {/* ── Calories row ── */}
                  <div className="space-y-2">
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Calories consommées</p>
                        <p className="text-4xl font-black text-slate-900 leading-tight">
                          {totals.kcal.toFixed(0)}
                          <span className="text-base font-bold text-slate-400 ml-1">kcal</span>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-slate-400">Objectif</p>
                        <p className="text-sm font-black text-slate-600">{profile.calorieGoal} kcal</p>
                        {remaining < 0
                          ? <p className="text-xs font-bold text-red-400">+{Math.abs(remaining).toFixed(0)} dépassé</p>
                          : <p className="text-xs font-bold text-emerald-500">{remaining.toFixed(0)} restantes</p>
                        }
                      </div>
                    </div>

                    {/* Barre de progression calories */}
                    <div className="relative h-3 bg-slate-100 rounded-full overflow-hidden">
                      <motion.div
                        className={cn(
                          "h-full rounded-full",
                          totals.kcal > profile.calorieGoal ? "bg-red-400" : "bg-emerald-400"
                        )}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min((totals.kcal / profile.calorieGoal) * 100, 100)}%` }}
                        transition={{ duration: 1, ease: "easeOut" }}
                      />
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-medium">
                      <Flame className="w-3 h-3 text-indigo-400" />
                      <span>Activités : +{totalBurned.toFixed(0)} kcal</span>
                      <span className="ml-auto font-bold text-slate-500">Net : {(totals.kcal - totalBurned).toFixed(0)} kcal</span>
                    </div>
                  </div>

                  {/* ── Macro circles ── */}
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: "Glucides", value: totals.carbs, goal: profile.carbsGoal, color: "#EC4899", track: "#FCE7F3" },
                      { label: "Protéines", value: totals.protein, goal: profile.proteinGoal, color: "#3B82F6", track: "#DBEAFE" },
                      { label: "Lipides", value: totals.fat, goal: profile.fatGoal, color: "#F97316", track: "#FFEDD5" },
                    ].map(({ label, value, goal, color, track }) => {
                      const pct = Math.min((value / goal) * 100, 100);
                      const over = value > goal;
                      const r = 28;
                      const circ = 2 * Math.PI * r;
                      return (
                        <div key={label} className="flex flex-col items-center gap-2">
                          <div className="relative w-20 h-20">
                            <svg viewBox="0 0 68 68" className="w-full h-full -rotate-90">
                              <circle cx="34" cy="34" r={r} fill="none" stroke={track} strokeWidth="7" />
                              <motion.circle
                                cx="34" cy="34" r={r}
                                fill="none"
                                stroke={over ? "#F87171" : color}
                                strokeWidth="7"
                                strokeLinecap="round"
                                strokeDasharray={circ}
                                initial={{ strokeDashoffset: circ }}
                                animate={{ strokeDashoffset: circ * (1 - pct / 100) }}
                                transition={{ duration: 1, ease: "easeOut" }}
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-base font-black leading-none" style={{ color: over ? "#F87171" : color }}>
                                {Math.round(pct)}%
                              </span>
                              <span className="text-[8px] font-bold text-slate-400 leading-none mt-0.5">{label}</span>
                            </div>
                          </div>
                          <div className="text-center">
                            <p className="text-sm font-black text-slate-800">{value.toFixed(0)}g</p>
                            {over
                              ? <p className="text-[10px] font-bold text-red-400">+{(value - goal).toFixed(0)}g dépassé</p>
                              : <p className="text-[10px] font-bold text-slate-400">{(goal - value).toFixed(0)}g restants</p>
                            }
                          </div>
                        </div>
                      );
                    })}
                  </div>

                </CardContent>
              </Card>
            </motion.div>

            {/* Barre de Recherche Rapide & Scan (CIQUAL + Open Food Facts + IA) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.1 }}
              className="bg-white p-2.5 rounded-3xl shadow-md border border-slate-100"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (quickSearchInput.trim()) {
                    setActiveMealIndex(null);
                    handleScanSuccess(quickSearchInput.trim());
                    setQuickSearchInput("");
                  }
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    type="text"
                    value={quickSearchInput}
                    onChange={(e) => setQuickSearchInput(e.target.value)}
                    placeholder="Rechercher un aliment (Banane, Poulet, Skyr...)"
                    className="pl-10 pr-8 h-11 rounded-2xl border-slate-100 bg-slate-50 font-semibold text-xs sm:text-sm focus-visible:ring-orange-500"
                  />
                  {quickSearchInput && (
                    <button
                      type="button"
                      onClick={() => setQuickSearchInput("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {quickSearchInput.trim() ? (
                  <Button
                    type="submit"
                    disabled={isLoading}
                    className="h-11 px-4 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs shadow-sm"
                  >
                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Chercher"}
                  </Button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMealIndex(null);
                      setIsScannerOpen(true);
                    }}
                    title="Scanner un code-barres"
                    className="h-11 px-3.5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-sm shadow-orange-500/20 transition-all active:scale-95"
                  >
                    <Scan className="w-4 h-4" />
                    <span>Scan</span>
                  </button>
                )}
              </form>
            </motion.div>

            {/* Meal Grid */}
            <div className="grid grid-cols-2 gap-4">
              {meals.map((meal, index) => {
                const mealKcal = meal.products.reduce((total, p) => total + (p.kcalPer100g * p.quantityGrams) / 100, 0);
                const theme = MEAL_CARD_THEMES[meal.title] || {
                  cardBg: meal.bg || "bg-white",
                  border: "border border-slate-100 dark:border-slate-800",
                  iconColor: meal.color,
                  accentGlow: "",
                };
                return (
                  <motion.div
                    key={meal.title}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.1 * (index + 1) }}
                  >
                    <Card
                      className={cn(
                        "shadow-lg hover:shadow-xl transition-all duration-300 rounded-[2rem] cursor-pointer overflow-hidden",
                        theme.border,
                        theme.cardBg,
                        theme.accentGlow
                      )}
                      onClick={() => setSelectedMealForView(index)}
                    >
                      <CardContent className="p-5 relative">
                        <div className="flex justify-between items-start">
                          <h3 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                            {meal.title}
                          </h3>
                          {(() => {
                            const MealIcon = ICON_MAP[meal.icon] || Apple;
                            return <MealIcon className={cn("w-7 h-7", theme.iconColor)} />;
                          })()}
                        </div>
                        <div className="mt-2">
                          <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight">
                            {mealKcal.toFixed(1)}{" "}
                            <span className="text-sm font-bold text-slate-500 dark:text-slate-400">kcal</span>
                          </p>
                          <p className="text-sm font-bold text-slate-400 dark:text-slate-400">
                            {meal.products.length} aliment(s)
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>

            {/* Grille d'actions rapides ergonomique (2x2) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.35 }}
              className="grid grid-cols-2 gap-3"
            >
              {/* Gemini AI Photo */}
              <button
                type="button"
                onClick={() => {
                  setTempModalApiKey(geminiApiKey);
                  setIsGeminiModalOpen(true);
                }}
                className="p-4 bg-gradient-to-br from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-3xl font-extrabold text-sm shadow-lg shadow-violet-500/20 flex items-center gap-3 transition-all active:scale-[0.98] text-left"
              >
                <div className="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-5 h-5 text-violet-100" />
                </div>
                <div className="leading-tight">
                  <span className="block font-black">Photo IA</span>
                  <span className="text-[10px] font-semibold opacity-80">
                    {aiProvider === "gemini"
                      ? `Gemini Helium · ${GEMINI_THINKING_LEVELS.find(l => l.id === geminiThinkingLevel)?.shortLabel || geminiThinkingLevel}`
                      : `${AI_PROVIDERS[aiProvider].shortName} · ${getActiveModel().replace(/-latest$/, "").replace(/-2409$/, "")}`}
                  </span>
                </div>
              </button>

              {/* Mes recettes */}
              <button
                type="button"
                onClick={() => {
                  setRecipeName("");
                  setRecipeIngredients([]);
                  setRecipeSearchQuery("");
                  setRecipeImageUrl("");
                  setEditingRecipeId(null);
                  setIsRecipeModalOpen(true);
                }}
                className="p-4 bg-gradient-to-br from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 text-white rounded-3xl font-extrabold text-sm shadow-lg shadow-pink-500/20 flex items-center gap-3 transition-all active:scale-[0.98] text-left"
              >
                <div className="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <ChefHat className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <span className="block font-black">Mes recettes</span>
                  <span className="text-[10px] font-semibold opacity-80">{savedRecipes.length} plat(s)</span>
                </div>
              </button>

              {/* Ajouter un exercice */}
              <button
                type="button"
                onClick={() => setIsActivityModalOpen(true)}
                className="p-4 bg-gradient-to-br from-blue-600 to-sky-600 hover:from-blue-700 hover:to-sky-700 text-white rounded-3xl font-extrabold text-sm shadow-lg shadow-blue-500/20 flex items-center gap-3 transition-all active:scale-[0.98] text-left"
              >
                <div className="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <Footprints className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <span className="block font-black">Activités</span>
                  <span className="text-[10px] font-semibold opacity-80">+{totalBurned.toFixed(0)} kcal</span>
                </div>
              </button>

              {/* Poids actuel */}
              <button
                type="button"
                onClick={() => {
                  setTempWeightInput(profile.currentWeight);
                  setTempWeightDate(format(new Date(), "yyyy-MM-dd"));
                  setIsWeightModalOpen(true);
                }}
                className="p-4 bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-3xl font-extrabold text-sm shadow-lg shadow-emerald-500/20 flex items-center gap-3 transition-all active:scale-[0.98] text-left"
              >
                <div className="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <span className="block font-black">{profile.currentWeight} kg</span>
                  <span className="text-[10px] font-semibold opacity-80">Obj. {profile.goalWeight} kg</span>
                </div>
              </button>
            </motion.div>
          </motion.main>
        ) : (
          <motion.main
            key="profile"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="px-6 space-y-6 max-w-md mx-auto mt-6"
          >
            {/* ─── Apparence : Mode Jour / Nuit / Système ───────────────────── */}
            <Card className="border-none shadow-xl rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-sm">
                  {isDarkMode ? (
                    <Moon className="w-4 h-4 text-indigo-400" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-500" />
                  )}
                  Apparence (Jour / Nuit)
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                  {themeOverride === null ? "Automatique" : themeOverride === "dark" ? "Mode Nuit" : "Mode Jour"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: "light" as const, label: "☀️ Jour" },
                  { id: "dark" as const, label: "🌙 Nuit" },
                  { id: null, label: "💻 Système" },
                ]).map((mode) => (
                  <button
                    key={mode.id ?? "system"}
                    type="button"
                    onClick={() => setExplicitTheme(mode.id)}
                    className={cn(
                      "h-10 rounded-xl font-bold text-xs border-2 transition-all",
                      themeOverride === mode.id
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300"
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </Card>

            <Card className="border-none shadow-xl rounded-3xl p-6 space-y-6">
              <div className="space-y-4">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-violet-500" />
                  Mon profil
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 space-y-2">
                    <Label className="text-xs text-slate-500">Sexe</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(["male", "female"] as Sex[]).map((s) => (
                        <button
                          key={s}
                          onClick={() => setProfile({...profile, sex: s})}
                          className={`h-11 rounded-xl font-bold text-sm border-2 transition-all ${
                            profile.sex === s
                              ? "bg-violet-500 text-white border-violet-500"
                              : "bg-white text-slate-500 border-slate-200"
                          }`}
                        >
                          {s === "male" ? "👨 Homme" : "👩 Femme"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-500">Âge</Label>
                    <Input type="number" value={profile.age}
                      onChange={(e) => setProfile({...profile, age: Number(e.target.value)})}
                      className="rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-500">Taille (cm)</Label>
                    <Input type="number" value={profile.height}
                      onChange={(e) => setProfile({...profile, height: Number(e.target.value)})}
                      className="rounded-xl" />
                  </div>
                   <div className="space-y-2">
                    <Label className="text-xs text-slate-500">Poids de départ (kg)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={startWeightInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(',', '.');
                        if (/^\d*\.?\d*$/.test(raw)) {
                          setStartWeightInput(raw);
                          const parsed = parseFloat(raw);
                          if (!isNaN(parsed) && parsed > 0) {
                            setProfile(prev => ({ ...prev, startWeight: parsed }));
                          }
                        }
                      }}
                      onBlur={() => {
                        if (startWeightInput === "" || isNaN(parseFloat(startWeightInput))) {
                          setStartWeightInput(String(profile.startWeight));
                        }
                      }}
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-500">Poids actuel (kg)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={currentWeightInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(',', '.');
                        if (/^\d*\.?\d*$/.test(raw)) {
                          setCurrentWeightInput(raw);
                          const parsed = parseFloat(raw);
                          if (!isNaN(parsed) && parsed > 0) {
                            logWeight(parsed);
                          }
                        }
                      }}
                      onBlur={() => {
                        if (currentWeightInput === "" || isNaN(parseFloat(currentWeightInput))) {
                          setCurrentWeightInput(String(profile.currentWeight));
                        }
                      }}
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-500">Poids objectif (kg)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={goalWeightInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(',', '.');
                        if (/^\d*\.?\d*$/.test(raw)) {
                          setGoalWeightInput(raw);
                          const parsed = parseFloat(raw);
                          if (!isNaN(parsed) && parsed > 0) {
                            setProfile(prev => ({ ...prev, goalWeight: parsed }));
                          }
                        }
                      }}
                      onBlur={() => {
                        if (goalWeightInput === "" || isNaN(parseFloat(goalWeightInput))) {
                          setGoalWeightInput(String(profile.goalWeight));
                        }
                      }}
                      className="rounded-xl"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs text-slate-500">Niveau d'activité</Label>
                  <div className="space-y-2">
                    {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => (
                      <button key={level}
                        onClick={() => setProfile({...profile, activityLevel: level})}
                        className={`w-full h-10 rounded-xl font-semibold text-sm border-2 transition-all text-left px-4 ${
                          profile.activityLevel === level
                            ? "bg-indigo-500 text-white border-indigo-500"
                            : "bg-white text-slate-500 border-slate-200"
                        }`}
                      >
                        {ACTIVITY_LABELS[level]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Graphique évolution du poids ── */}
              <div className="space-y-3 pt-4 border-t">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <Scale className="w-5 h-5 text-emerald-500" />
                  Évolution du poids
                </h3>
                <div className="bg-slate-50 rounded-2xl p-4">
                  {(() => {
                    // Point de départ fixe + historique des pesées
                    const startEntry = { date: weightHistory[0]?.date ?? format(new Date(), "yyyy-MM-dd"), weight: profile.startWeight };
                    const all = weightHistory.length > 0
                      ? [startEntry, ...weightHistory.filter(e => e.weight !== profile.startWeight || e.date !== startEntry.date)]
                      : [startEntry];

                    const goal = profile.goalWeight;
                    const weights = all.map(e => e.weight);
                    const minW = Math.min(...weights, goal) - 1;
                    const maxW = Math.max(...weights, profile.startWeight) + 1;
                    const range = maxW - minW || 1;

                    const W = 320, H = 150, padL = 36, padR = 16, padT = 16, padB = 20;
                    const innerW = W - padL - padR;
                    const innerH = H - padT - padB;

                    // Dates → position X proportionnelle au temps
                    const dates = all.map(e => new Date(e.date).getTime());
                    const minDate = dates[0];
                    const maxDate = Math.max(...dates, minDate + 86400000);
                    const timeRange = maxDate - minDate || 1;

                    const toX = (date: string) => padL + ((new Date(date).getTime() - minDate) / timeRange) * innerW;
                    const toY = (w: number) => padT + (1 - (w - minW) / range) * innerH;
                    const goalY = toY(goal);

                    const points = all.map(e => `${toX(e.date)},${toY(e.weight)}`).join(" ");

                    // Axe Y : quelques graduations
                    const yTicks = Array.from({ length: 4 }, (_, i) => minW + Math.round((range / 3) * i * 10) / 10);

                    return (
                      <div className="space-y-2">
                        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 150 }}>
                          {/* Graduations Y */}
                          {yTicks.map((t, i) => (
                            <g key={i}>
                              <line x1={padL} y1={toY(t)} x2={W - padR} y2={toY(t)}
                                stroke="#E2E8F0" strokeWidth="1" />
                              <text x={padL - 3} y={toY(t) + 3} textAnchor="end" fontSize="8" fill="#94A3B8">
                                {t.toFixed(0)}
                              </text>
                            </g>
                          ))}

                          {/* Ligne objectif en pointillé */}
                          <line x1={padL} y1={goalY} x2={W - padR} y2={goalY}
                            stroke="#10B981" strokeWidth="1.5" strokeDasharray="5 3" opacity="0.7" />
                          <text x={W - padR + 1} y={goalY + 3} fontSize="8" fill="#10B981" fontWeight="bold">
                            {goal}
                          </text>

                          {/* Zone remplie */}
                          {all.length > 1 && (
                            <polyline
                              points={`${toX(all[0].date)},${H - padB} ${points} ${toX(all[all.length - 1].date)},${H - padB}`}
                              fill="#10B981" fillOpacity="0.08" stroke="none"
                            />
                          )}

                          {/* Courbe */}
                          {all.length > 1 && (
                            <polyline points={points} fill="none"
                              stroke="#10B981" strokeWidth="2.5"
                              strokeLinecap="round" strokeLinejoin="round" />
                          )}

                          {/* Points + valeurs */}
                          {all.map((e, i) => (
                            <g key={i}>
                              <circle cx={toX(e.date)} cy={toY(e.weight)} r="4"
                                fill="white" stroke="#10B981" strokeWidth="2" />
                              <text x={toX(e.date)} y={toY(e.weight) - 7}
                                textAnchor="middle" fontSize="9" fill="#374151" fontWeight="bold">
                                {e.weight}
                              </text>
                            </g>
                          ))}

                          {/* Axe X : dates */}
                          {all.map((e, i) => {
                            // N'afficher que 1ère, dernière, et milieu si > 3 points
                            const show = i === 0 || i === all.length - 1 || (all.length > 3 && i === Math.floor(all.length / 2));
                            if (!show) return null;
                            return (
                              <text key={i} x={toX(e.date)} y={H - 3}
                                textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}
                                fontSize="8" fill="#94A3B8">
                                {format(parseISO(e.date), "d MMM", { locale: fr })}
                              </text>
                            );
                          })}
                        </svg>

                        {/* Stats */}
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <div className="text-center bg-white rounded-xl p-2">
                            <p className="text-[10px] text-slate-400">Départ</p>
                            <p className="text-sm font-black text-slate-700">{profile.startWeight} kg</p>
                          </div>
                          <div className="text-center bg-white rounded-xl p-2">
                            <p className="text-[10px] text-slate-400">Actuel</p>
                            <p className="text-sm font-black text-emerald-600">{profile.currentWeight} kg</p>
                          </div>
                          <div className="text-center bg-white rounded-xl p-2">
                            <p className="text-[10px] text-slate-400">Objectif</p>
                            <p className="text-sm font-black text-slate-600">{goal} kg</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <p className="text-[10px] text-slate-400">
                            {weightHistory.length} pesée{weightHistory.length > 1 ? 's' : ''} enregistrée{weightHistory.length > 1 ? 's' : ''}
                            {' · '}
                            {profile.currentWeight > goal
                              ? `${(profile.currentWeight - goal).toFixed(1)} kg à perdre`
                              : profile.currentWeight < goal
                                ? `${(goal - profile.currentWeight).toFixed(1)} kg à prendre`
                                : '🎯 Objectif atteint !'
                            }
                          </p>
                          {weightHistory.length > 0 && (
                            <button
                              onClick={() => setWeightHistory([])}
                              className="text-[10px] text-slate-300 hover:text-red-400 transition-colors"
                            >
                              Effacer
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <Flame className="w-5 h-5 text-orange-500" />
                  Objectif Calories
                </h3>
                <div className="space-y-2">
                  <Label className="text-xs text-slate-500">Calories Journalières (kcal)</Label>
                  <Input type="number" value={profile.calorieGoal}
                    onChange={(e) => setProfile({...profile, calorieGoal: Number(e.target.value)})}
                    className="rounded-xl text-lg font-bold" />
                </div>
                {(() => {
                  const rec = computeRecommendations(profile);
                  return (
                    <div className="bg-orange-50 rounded-2xl p-3 space-y-1">
                      <p className="text-xs font-bold text-orange-600">💡 Dépense estimée (TDEE) : {rec.tdee} kcal/jour</p>
                      <p className="text-[10px] text-orange-400">Métabolisme de base : {rec.bmr} kcal · {ACTIVITY_LABELS[profile.activityLevel]}</p>
                      <button onClick={() => setProfile({...profile, calorieGoal: rec.tdee})}
                        className="text-[10px] font-bold text-orange-500 underline">
                        Utiliser cette valeur
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-4 pt-4 border-t">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2">
                    <Dna className="w-5 h-5 text-blue-500" />
                    Objectifs Macros (g)
                  </h3>
                  <button
                    onClick={() => {
                      const rec = computeRecommendations(profile);
                      setProfile({...profile, proteinGoal: rec.protein, carbsGoal: rec.carbs, fatGoal: rec.fat});
                    }}
                    className="text-xs font-bold text-indigo-500 bg-indigo-50 px-3 py-1 rounded-full flex items-center gap-1"
                  >
                    <Zap className="w-3 h-3" /> Calculer
                  </button>
                </div>
                {(() => {
                  const rec = computeRecommendations(profile);
                  return (
                    <div className="bg-blue-50 rounded-2xl p-3 space-y-1 text-[10px] text-blue-500">
                      <p className="font-bold text-blue-600">Préconisation ({rec.source}) :</p>
                      <div className="grid grid-cols-3 gap-2 mt-1">
                        <div className="text-center">
                          <p className="font-black text-blue-700 text-sm">{rec.protein}g</p>
                          <p>Protéines</p>
                          <p className="text-[9px] text-blue-400">{PROTEIN_FACTORS[profile.activityLevel]}g/kg</p>
                        </div>
                        <div className="text-center">
                          <p className="font-black text-blue-700 text-sm">{rec.carbs}g</p>
                          <p>Glucides</p>
                          <p className="text-[9px] text-blue-400">~45-50% kcal</p>
                        </div>
                        <div className="text-center">
                          <p className="font-black text-blue-700 text-sm">{rec.fat}g</p>
                          <p>Lipides</p>
                          <p className="text-[9px] text-blue-400">~35% kcal</p>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label className="text-[10px] text-slate-500 flex items-center gap-1"><Dna className="w-3 h-3" /> Prot</Label>
                    <Input type="number" value={profile.proteinGoal}
                      onChange={(e) => setProfile({...profile, proteinGoal: Number(e.target.value)})}
                      className="rounded-xl px-2" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] text-slate-500 flex items-center gap-1"><Wheat className="w-3 h-3" /> Gluc</Label>
                    <Input type="number" value={profile.carbsGoal}
                      onChange={(e) => setProfile({...profile, carbsGoal: Number(e.target.value)})}
                      className="rounded-xl px-2" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] text-slate-500 flex items-center gap-1"><Droplets className="w-3 h-3" /> Lipi</Label>
                    <Input type="number" value={profile.fatGoal}
                      onChange={(e) => setProfile({...profile, fatGoal: Number(e.target.value)})}
                      className="rounded-xl px-2" />
                  </div>
                </div>
              </div>

              <Button
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl h-14 mt-4"
                onClick={() => setView("dashboard")}
              >
                <Save className="w-5 h-5 mr-2" />
                Enregistrer & Retour
              </Button>
            </Card>

            {/* ─── Multi-Provider AI Settings Card ─────────────────────────────────── */}
            <Card className="border-none shadow-xl rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-violet-500 animate-pulse" />
                  Moteur d'IA (Photo & Estimation)
                </h3>
                <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">
                  {AI_PROVIDERS[aiProvider].shortName}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Choisissez votre fournisseur d'intelligence artificielle pour la reconnaissance photo et l'estimation de plats. Vos clés API sont stockées uniquement dans votre navigateur.
              </p>

              {/* Sélecteur de fournisseur */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl">
                {(["gemini", "openai", "mistral"] as AiProvider[]).map((pId) => {
                  const pMeta = AI_PROVIDERS[pId];
                  const isSelected = aiProvider === pId;
                  const hasKey = !!getActiveApiKey(pId);
                  return (
                    <button
                      key={pId}
                      type="button"
                      onClick={() => setAiProvider(pId)}
                      className={cn(
                        "py-2 px-1.5 rounded-xl text-center transition-all flex flex-col items-center gap-0.5 relative",
                        isSelected
                          ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-extrabold shadow-sm"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      )}
                    >
                      <span className="text-[11px] leading-tight flex items-center gap-1">
                        {pMeta.shortName}
                        {hasKey && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" title="Clé configurée" />
                        )}
                      </span>
                      <span className="text-[8.5px] opacity-75 leading-tight truncate max-w-full">
                        {pId === "mistral" ? "🇫🇷 Mistral" : pId === "openai" ? "ChatGPT" : "Gratuit"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Info & console de clé */}
              {(() => {
                const currentMeta = AI_PROVIDERS[aiProvider];
                const currentKey = getActiveApiKey(aiProvider);
                const currentModel = getActiveModel(aiProvider);

                return (
                  <div className="space-y-4 pt-1">
                    <div className={cn("rounded-2xl p-3 border flex items-start gap-2.5", currentMeta.colorTheme.activeBg, currentMeta.colorTheme.border)}>
                      <Zap className={cn("w-4 h-4 mt-0.5 flex-shrink-0", currentMeta.colorTheme.text)} />
                      <div className="space-y-0.5 text-xs">
                        <div className="flex items-center gap-2">
                          <p className={cn("font-extrabold", currentMeta.colorTheme.text)}>
                            {currentMeta.name}
                          </p>
                          <span className={cn("text-[9px] font-bold px-1.5 py-0.2 rounded-full", currentMeta.colorTheme.badgeBg, currentMeta.colorTheme.badgeText)}>
                            {currentMeta.badge}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-normal">
                          {currentMeta.description}
                        </p>
                        <a 
                          href={currentMeta.keyConsoleUrl} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className={cn("text-[10px] font-bold hover:underline inline-flex items-center gap-1 mt-1", currentMeta.colorTheme.text)}
                        >
                          Créer une clé API sur {currentMeta.keyConsoleName}
                          <ExternalLink className="w-3 h-3 ml-0.5" />
                        </a>
                      </div>
                    </div>

                    {/* Saisie clé API */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs text-slate-500 dark:text-slate-400">
                          Clé API {currentMeta.shortName}
                        </Label>
                        {currentKey ? (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" />
                            Clé active
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                            Clé serveur ou vide
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Input
                          type="password"
                          placeholder={currentMeta.keyPlaceholder}
                          value={currentKey}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            if (aiProvider === "gemini") setGeminiApiKey(val);
                            else if (aiProvider === "openai") setOpenAiApiKey(val);
                            else if (aiProvider === "mistral") setMistralApiKey(val);
                          }}
                          className={cn("rounded-xl pr-10 font-mono text-sm border-slate-200 dark:border-slate-700 focus-visible:ring-2", currentMeta.colorTheme.ring)}
                        />
                        {currentKey && (
                          <button
                            onClick={() => {
                              if (aiProvider === "gemini") setGeminiApiKey("");
                              else if (aiProvider === "openai") setOpenAiApiKey("");
                              else if (aiProvider === "mistral") setMistralApiKey("");
                            }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                            type="button"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Sélection du modèle */}
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <Cpu className={cn("w-3.5 h-3.5", currentMeta.colorTheme.text)} />
                          Modèle {currentMeta.shortName} actif
                        </Label>
                        <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", currentMeta.colorTheme.badgeBg, currentMeta.colorTheme.badgeText)}>
                          {currentModel}
                        </span>
                      </div>

                      {/* Raccourcis modèles suggérés */}
                      <div className={cn("grid gap-1.5", currentMeta.models.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
                        {currentMeta.models.map((m) => {
                          const isCurrentModel = currentModel === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                if (aiProvider === "gemini") setGeminiModel(m.id);
                                else if (aiProvider === "openai") setOpenAiModel(m.id);
                                else if (aiProvider === "mistral") setMistralModel(m.id);
                              }}
                              className={cn(
                                "text-left p-2 rounded-xl border text-xs transition-all flex flex-col gap-0.5",
                                isCurrentModel
                                  ? cn("shadow-xs font-bold", currentMeta.colorTheme.border, currentMeta.colorTheme.activeBg, currentMeta.colorTheme.text)
                                  : "border-slate-200 dark:border-slate-700 hover:border-slate-300 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800"
                              )}
                            >
                              <span className="text-[11px] leading-tight font-semibold flex items-center justify-between">
                                <span className="truncate">{m.label}</span>
                                {m.id === currentMeta.defaultModel && (
                                  <span className="text-[8px] bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 px-1 rounded ml-1">
                                    Défaut
                                  </span>
                                )}
                              </span>
                              <span className="text-[9px] text-slate-400 leading-tight">{m.tag}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Niveau de réflexion pour Gemini Helium */}
                      {aiProvider === "gemini" && (
                        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs text-slate-500 dark:text-slate-400">
                              Niveau de réflexion (Helium)
                            </Label>
                            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", currentMeta.colorTheme.badgeBg, currentMeta.colorTheme.badgeText)}>
                              {GEMINI_THINKING_LEVELS.find(l => l.id === geminiThinkingLevel)?.label || geminiThinkingLevel}
                            </span>
                          </div>
                          <div className="grid grid-cols-5 gap-1">
                            {GEMINI_THINKING_LEVELS.map((lvl) => {
                              const isActive = geminiThinkingLevel === lvl.id;
                              return (
                                <button
                                  key={lvl.id}
                                  type="button"
                                  onClick={() => setGeminiThinkingLevel(lvl.id)}
                                  className={cn(
                                    "py-1.5 px-1 rounded-xl border text-[10px] font-bold transition-all text-center",
                                    isActive
                                      ? cn("shadow-xs", currentMeta.colorTheme.border, currentMeta.colorTheme.activeBg, currentMeta.colorTheme.text)
                                      : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800"
                                  )}
                                >
                                  {lvl.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[10px] text-slate-400 leading-tight">
                            {GEMINI_THINKING_LEVELS.find(l => l.id === geminiThinkingLevel)?.tag}
                          </p>
                        </div>
                      )}

                      {/* Saisie manuelle d'un nom de modèle personnalisé */}
                      <div className="space-y-1 pt-1">
                        <Label className="text-[10px] text-slate-400">
                          Nom du modèle personnalisé (si nouveau modèle publié)
                        </Label>
                        <Input
                          type="text"
                          placeholder={currentMeta.defaultModel}
                          value={currentModel}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            if (aiProvider === "gemini") setGeminiModel(val);
                            else if (aiProvider === "openai") setOpenAiModel(val);
                            else if (aiProvider === "mistral") setMistralModel(val);
                          }}
                          className="rounded-xl font-mono text-xs border-slate-200 dark:border-slate-700 h-9"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </Card>

            <Card className="border-none shadow-xl rounded-3xl p-6 space-y-4">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Download className="w-5 h-5 text-emerald-500" />
                Sauvegarde & Restauration
              </h3>
              <p className="text-xs text-slate-400">
                Exporte toutes tes données (repas, activités, historique, favoris, profil) dans un fichier JSON local.
              </p>
              <Button
                className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-2xl h-12"
                onClick={handleExport}
              >
                <Download className="w-4 h-4 mr-2" />
                Exporter mes données
              </Button>
              <div className="relative">
                <Button
                  variant="outline"
                  className="w-full border-2 border-slate-200 text-slate-600 font-bold rounded-2xl h-12 hover:border-indigo-400 hover:text-indigo-600"
                  onClick={() => document.getElementById("import-file")?.click()}
                >
                  <Upload className="w-4 h-4 mr-2" />
                  Restaurer depuis un fichier
                </Button>
                <input
                  id="import-file"
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={handleImport}
                />
              </div>
              <p className="text-[10px] text-slate-300 text-center">
                ⚠️ La restauration remplace toutes les données existantes
              </p>
            </Card>
          </motion.main>
        )}
      </AnimatePresence>



      {/* ─── History Dialog ─────────────────────────────────────────────────── */}
      <Dialog open={isHistoryOpen} onOpenChange={(open) => { setIsHistoryOpen(open); if (!open) { setHistorySearch(""); } }}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-0 overflow-hidden max-h-[92vh] flex flex-col h-[92vh]">
          <div className="p-5 pb-0 border-b bg-white">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 mb-4">
                <History className="w-5 h-5 text-indigo-500" />
                Historique & Favoris
              </DialogTitle>
            </DialogHeader>
            {/* Search bar */}
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Rechercher un aliment..."
                className="pl-9 rounded-xl h-10 bg-slate-50 border-slate-200"
              />
            </div>
            {/* Tabs */}
            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                onClick={() => setHistoryTab("recent")}
                className={cn(
                  "h-9 rounded-xl text-sm font-bold transition-all",
                  historyTab === "recent"
                    ? "bg-indigo-500 text-white shadow-sm"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                )}
              >
                Récents ({productHistory.length})
              </button>
              <button
                onClick={() => setHistoryTab("favorites")}
                className={cn(
                  "h-9 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-1.5",
                  historyTab === "favorites"
                    ? "bg-yellow-400 text-white shadow-sm"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                )}
              >
                <Star className={cn("w-3.5 h-3.5", historyTab === "favorites" ? "fill-white" : "")} />
                Favoris ({favorites.length})
              </button>
            </div>
          </div>

          <div
            ref={historyScrollRef}
            className="overflow-y-scroll p-5 flex-1 min-h-0"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {filteredHistory.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {historyTab === "favorites" ? "Vos favoris" : "Aliments récents"}
                    {historySearch && ` · "${historySearch}"`}
                  </p>
                  {historyTab === "recent" && (
                    <button
                      className="text-[10px] text-slate-400 hover:text-red-500 font-bold transition-colors"
                      onClick={() => setProductHistory([])}
                    >
                      Tout effacer
                    </button>
                  )}
                </div>
                {filteredHistory.map((product, idx) => (
                  <HistoryItem
                    key={product.id ? `hist-${product.id}` : `hist-name-${product.name}-${idx}`}
                    product={product}
                    onOpen={() => {
                      openProductFromHistory(product);
                      setIsHistoryOpen(false);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center">
                  {historyTab === "favorites"
                    ? <Star className="w-8 h-8 text-slate-200" />
                    : <History className="w-8 h-8 text-slate-200" />
                  }
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-slate-400">
                    {historyTab === "favorites" ? "Aucun favori" : historySearch ? "Aucun résultat" : "Aucun historique"}
                  </p>
                  <p className="text-xs text-slate-300">
                    {historyTab === "favorites"
                      ? "Appuyez sur ⭐ pour mettre un produit en favori."
                      : historySearch
                        ? "Essayez un autre mot-clé."
                        : "Vos aliments scannés apparaîtront ici."
                    }
                  </p>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Date Picker ────────────────────────────────────────────────────── */}
      <Dialog open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Choisir une date</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <Input
              type="date"
              value={format(currentDate, "yyyy-MM-dd")}
              onChange={(e) => {
                const newDate = parseISO(e.target.value);
                if (!isNaN(newDate.getTime())) {
                  setCurrentDate(newDate);
                  setIsDatePickerOpen(false);
                }
              }}
              className="rounded-xl text-lg h-12"
            />
            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" className="rounded-xl"
                onClick={() => { setCurrentDate(new Date()); setIsDatePickerOpen(false); }}>
                Aujourd'hui
              </Button>
              <Button variant="outline" className="rounded-xl" onClick={() => setIsDatePickerOpen(false)}>
                Annuler
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Search Results Dialog ──────────────────────────────────────────── */}
      <Dialog open={isSearchModalOpen} onOpenChange={setIsSearchModalOpen}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-0 overflow-hidden max-h-[92vh] flex flex-col h-[92vh]">
          <div className="p-5 pb-3 border-b bg-white space-y-3">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-base">
                  <Search className="w-5 h-5 text-indigo-500" />
                  Recherche nutritionnelle
                </span>
                <span className="text-[10px] font-bold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full">
                  {searchResults.length} résultat{searchResults.length > 1 ? "s" : ""}
                </span>
              </DialogTitle>
            </DialogHeader>

            {/* Barre de recherche en direct dans la modale */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (lastSearchQuery.trim()) {
                  handleScanSuccess(lastSearchQuery.trim());
                }
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  value={lastSearchQuery}
                  onChange={(e) => {
                    setLastSearchQuery(e.target.value);
                    setTempName(e.target.value);
                  }}
                  placeholder="Affiner (ex: poulet, riz cuit, yaourt...)"
                  className="pl-9 rounded-xl h-10 bg-slate-50 border-slate-200 text-sm font-medium"
                />
              </div>
              <Button
                type="submit"
                disabled={isLoading || !lastSearchQuery.trim()}
                className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Chercher"}
              </Button>
            </form>

            {/* Filtres par source : Tous / CIQUAL / Marques OFF */}
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: "ALL", label: `Tous (${searchResults.length})` },
                { id: "CIQUAL", label: `🇫🇷 CIQUAL (${searchResults.filter((p) => p.source === "CIQUAL").length})` },
                { id: "OFF", label: `🛒 Marques (${searchResults.filter((p) => p.source === "OFF").length})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSearchSourceFilter(tab.id)}
                  className={cn(
                    "h-8 rounded-xl text-[11px] font-bold transition-all",
                    searchSourceFilter === tab.id
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={searchScrollRef}
            className="overflow-y-scroll p-5 pt-3 flex-1 min-h-0"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {(() => {
              const displayedResults = searchResults.filter((p) =>
                searchSourceFilter === "ALL" ? true : p.source === searchSourceFilter
              );

              return (
                <div className="grid grid-cols-1 gap-2.5">
                  {displayedResults.length > 0 ? (
                    displayedResults.map((product, idx) => (
                      <button
                        key={product.id || `${product.name}-${idx}`}
                        onClick={() => {
                          setScannedProduct(product);
                          setIsSearchModalOpen(false);
                          setIsProductModalOpen(true);
                          setTempQuantity(product.servingQuantity || 100);
                        }}
                        className="w-full flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100 hover:bg-slate-100 hover:border-indigo-200 transition-all text-left group"
                      >
                        <div className="w-12 h-12 rounded-xl bg-white flex-shrink-0 overflow-hidden flex items-center justify-center border border-slate-100">
                          {product.imageUrl ? (
                            <img src={product.imageUrl} alt="" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                          ) : product.source === "CIQUAL" ? (
                            <span className="text-lg">🇫🇷</span>
                          ) : (
                            <Apple className="w-6 h-6 text-slate-300" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-slate-800 truncate group-hover:text-indigo-600 transition-colors">
                              {product.name}
                            </p>
                            <span
                              className={cn(
                                "text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase flex-shrink-0",
                                product.source === "CIQUAL"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : product.source === "IA"
                                    ? "bg-violet-100 text-violet-700"
                                    : "bg-blue-100 text-blue-700"
                              )}
                            >
                              {product.source === "CIQUAL" ? "CIQUAL" : product.source}
                            </span>
                          </div>
                          {product.brand && (
                            <p className="text-[10px] text-slate-400 truncate font-medium">{product.brand}</p>
                          )}
                          <div className="flex items-center gap-2 mt-1 text-[10px] font-semibold">
                            <span className="text-orange-600 font-extrabold">
                              {Math.round(product.kcalPer100g || 0)} kcal/100g
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="text-slate-500">
                              P: {Number(product.proteinsPer100g || 0).toFixed(1)}g
                            </span>
                            <span className="text-slate-500">
                              G: {Number(product.carbsPer100g || 0).toFixed(1)}g
                            </span>
                            <span className="text-slate-500">
                              L: {Number(product.fatPer100g || 0).toFixed(1)}g
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 flex-shrink-0" />
                      </button>
                    ))
                  ) : (
                    <div className="text-center py-8 space-y-2">
                      <p className="text-sm font-bold text-slate-500">
                        Aucun aliment trouvé dans cette catégorie
                      </p>
                      <p className="text-xs text-slate-400">
                        Utilisez l'estimation IA Gemini ci-dessous pour obtenir les valeurs nutritionnelles exactes.
                      </p>
                    </div>
                  )}

                  {/* Actions IA & Création manuelle */}
                  <div className="pt-4 mt-2 border-t border-slate-100 space-y-2.5">
                    <p className="text-[11px] font-bold text-slate-400 text-center">
                      Plat fait maison, restaurant ou produit introuvable ?
                    </p>
                    <Button
                      type="button"
                      disabled={isAiTextEstimating || !(lastSearchQuery || tempName).trim()}
                      onClick={() => handleGeminiTextEstimate(lastSearchQuery || tempName)}
                      className="w-full rounded-2xl h-11 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-extrabold text-xs shadow-md shadow-violet-500/20 flex items-center justify-center gap-2"
                    >
                      {isAiTextEstimating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Estimation par {AI_PROVIDERS[aiProvider].shortName} ({getActiveModel()})...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          Estimer « {(lastSearchQuery || tempName).slice(0, 28)} » avec {AI_PROVIDERS[aiProvider].shortName}
                        </>
                      )}
                    </Button>

                    <Button
                      variant="outline"
                      className="w-full rounded-2xl border-dashed border-2 h-10 text-xs font-bold"
                      onClick={() => {
                        setScannedProduct({
                          id: Math.random().toString(),
                          name: lastSearchQuery || tempName || "Aliment personnalisé",
                          kcalPer100g: 0,
                          proteinsPer100g: 0,
                          carbsPer100g: 0,
                          fatPer100g: 0,
                          imageUrl: "",
                          source: "OFF",
                          servingQuantity: 100,
                        });
                        setIsSearchModalOpen(false);
                        setIsProductModalOpen(true);
                      }}
                    >
                      Saisir les macros manuellement
                    </Button>
                  </div>
                </div>
              );
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Scanner Dialog ──────────────────────────────────────────────────── */}
      <Dialog open={isScannerOpen} onOpenChange={(open) => {
        if (!open) {
          scannerRef.current?.stopCamera();
          setIsScannerOpen(false);
          if (isScanningForRecipe) {
            setIsRecipeModalOpen(true);
            setIsScanningForRecipe(false);
          }
        } else {
          setIsScannerOpen(true);
          setTempName("");
        }
      }}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-0 overflow-hidden max-h-[92vh] flex flex-col h-[92vh]">
          <div className="p-6 pb-4 border-b bg-white">
            <DialogHeader>
              <DialogTitle>
                {activeMealIndex !== null
                  ? `Ajouter au ${meals[activeMealIndex]?.title}`
                  : "Scanner un produit"
                }
              </DialogTitle>
            </DialogHeader>
          </div>
          <div
            ref={scannerScrollRef}
            className="overflow-y-scroll p-6 pt-4 flex-1 min-h-0 space-y-6"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="space-y-2">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Scanner ou Saisir</h4>
              <Scanner
                ref={scannerRef}
                isOpen={isScannerOpen}
                onScanSuccess={handleScanSuccess}
              />
            </div>

            {productHistory.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Historique récent</h4>
                <div className="grid grid-cols-1 gap-2">
                  {productHistory.map((product, idx) => (
                    <HistoryItem
                      key={product.id ? `scan-${product.id}` : `scan-name-${product.name}-${idx}`}
                      product={product}
                      showMealButtons={activeMealIndex !== null}
                      onOpen={() => {
                        openProductFromHistory(product, activeMealIndex ?? undefined);
                        setIsScannerOpen(false);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {isLoading && (
              <div className="flex items-center justify-center gap-2 text-slate-500 py-4">
                <Loader2 className="w-4 h-4 animate-spin" />
                Recherche du produit...
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Recipes Dialog ─────────────────────────────────────────────────── */}
      <Dialog open={isRecipeModalOpen} onOpenChange={setIsRecipeModalOpen}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-0 overflow-hidden max-h-[92vh] flex flex-col h-[92vh]">
          <div className="p-6 pb-2 border-b bg-white flex-shrink-0">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-800">
                <ChefHat className="w-5 h-5 text-pink-600 animate-pulse" />
                Mes recettes
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400">
                Créez ou gérez vos plats composés personnalisés.
              </DialogDescription>
            </DialogHeader>

            {/* Onglets Créer / Liste des recettes */}
            <div className="grid grid-cols-2 gap-2 mt-4 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setRecipeModalActiveTab("create")}
                className={cn(
                  "py-2 text-xs font-black rounded-lg transition-all flex items-center justify-center gap-1.5",
                  recipeModalActiveTab === "create"
                    ? "bg-white text-pink-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-700"
                )}
              >
                <Plus className="w-3.5 h-3.5" />
                {editingRecipeId ? "Modifier le plat" : "Créer un plat"}
              </button>
              <button
                type="button"
                onClick={() => setRecipeModalActiveTab("list")}
                className={cn(
                  "py-2 text-xs font-black rounded-lg transition-all flex items-center justify-center gap-1.5",
                  recipeModalActiveTab === "list"
                    ? "bg-white text-pink-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-700"
                )}
              >
                <ChefHat className="w-3.5 h-3.5" />
                Plats enregistrés ({savedRecipes.length})
              </button>
            </div>
          </div>

          {recipeModalActiveTab === "list" ? (
            /* Onglet 2: Liste des recettes existantes */
            <div className="flex-1 overflow-y-auto p-6 space-y-4 min-h-0 bg-slate-50/50">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Vos recettes existantes</h3>
              {savedRecipes.length > 0 ? (
                <div className="space-y-3">
                  {savedRecipes.map((recipe, idx) => (
                    <div
                      key={recipe.id || `saved-recipe-${idx}`}
                      className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-pink-100/50 hover:border-pink-200 transition-all shadow-sm"
                    >
                      {/* Image / Icone */}
                      <div className="w-12 h-12 rounded-xl bg-slate-50 flex-shrink-0 border border-slate-100 flex items-center justify-center overflow-hidden">
                        {recipe.imageUrl ? (
                          <img src={recipe.imageUrl} alt="" className="w-full h-full object-contain" />
                        ) : (
                          <ChefHat className="w-6 h-6 text-pink-500 animate-pulse" />
                        )}
                      </div>
                      
                      {/* Description */}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold text-slate-800 truncate">{recipe.name.replace(/^\[Recette\]\s*/, "")}</p>
                        <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                          {recipe.kcalPer100g} kcal/100g · {recipe.ingredients?.length || 0} ingr.
                        </p>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {/* Supprimer la recette (poubelle) */}
                        <button
                          type="button"
                          onClick={() => deleteRecipe(recipe.name)}
                          className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-500 transition-colors border border-red-100"
                          title="Supprimer la recette"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        {/* Modifier la recette (crayon) */}
                        <button
                          type="button"
                          onClick={() => {
                            openRecipeForEdit(recipe);
                            setRecipeModalActiveTab("create");
                          }}
                          className="p-2 rounded-xl bg-pink-50 hover:bg-pink-100 text-pink-600 transition-colors border border-pink-100"
                          title="Modifier la recette"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {/* Ajouter comme ingrédient (Plus) */}
                        <button
                          type="button"
                          onClick={() => {
                            addIngredientToRecipe(recipe);
                            setRecipeModalActiveTab("create");
                          }}
                          className="p-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white transition-colors"
                          title="Ajouter à la composition"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 px-4 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400 space-y-2 bg-white mt-4">
                  <ChefHat className="w-12 h-12 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold">Aucune recette enregistrée</p>
                  <p className="text-xs text-slate-400">Vos recettes créées apparaîtront ici pour modification ou ajout.</p>
                </div>
              )}
            </div>
          ) : (
            /* Onglet 1: Formulaire de création / modification */
            <>
              <div className="flex-1 overflow-y-auto p-6 space-y-6 min-h-0">
            {/* Nom de la recette & Image */}
            <div className="flex gap-4 items-center bg-slate-50 p-3 rounded-2xl border border-slate-100">
              <div 
                onClick={() => document.getElementById('recipe-custom-image-input')?.click()}
                className="relative w-16 h-16 rounded-xl bg-white p-1 shadow-sm border border-slate-100 flex items-center justify-center overflow-hidden cursor-pointer group flex-shrink-0"
                title="Ajouter une photo pour la recette"
              >
                {recipeImageUrl ? (
                  <img
                    src={recipeImageUrl}
                    alt=""
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ChefHat className="w-6 h-6 text-slate-300 group-hover:text-pink-500 transition-colors" />
                )}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-xl">
                  <Plus className="w-5 h-5 text-white" />
                </div>
                <input
                  type="file"
                  id="recipe-custom-image-input"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onloadend = async () => {
                      const base64 = reader.result as string;
                      const compressed = await compressAndResizeImage(base64);
                      setRecipeImageUrl(compressed);
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </div>
              <div className="flex-1 min-w-0">
                <Label className="text-xs font-bold text-slate-500 mb-1 block">Nom de la recette</Label>
                <Input
                  type="text"
                  placeholder="Ex: Mon gâteau choco, Salade..."
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  className="rounded-xl h-10 border-slate-200 focus-visible:ring-pink-500 font-bold bg-white"
                />
              </div>
            </div>

            {/* Ingrédients ajoutés */}
            <div className="space-y-3">
              <Label className="text-xs font-bold text-slate-500 flex items-center justify-between">
                <span>Ingrédients ({recipeIngredients.length})</span>
                <span className="text-[10px] text-slate-400 font-medium">Quantité en grammes</span>
              </Label>

              {recipeIngredients.length > 0 ? (
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {recipeIngredients.map((ingredient) => (
                    <div key={ingredient.id} className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-700 truncate">{ingredient.product.name}</p>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {ingredient.product.kcalPer100g} kcal/100g
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={ingredient.quantity === 0 ? '' : ingredient.quantity}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            let v = e.target.value.replace(',', '.');
                            if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                            updateIngredientQuantity(ingredient.id, parseInt(v) || 0);
                          }}
                          className="w-16 h-8 text-center rounded-lg border-slate-200 focus-visible:ring-pink-500 text-xs font-extrabold p-1"
                        />
                        <button
                          onClick={() => removeIngredientFromRecipe(ingredient.id)}
                          className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 px-4 rounded-2xl border-2 border-dashed border-slate-100 text-slate-400 space-y-1">
                  <Utensils className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold">Aucun ingrédient</p>
                  <p className="text-[10px] text-slate-400">Recherchez ci-dessous pour ajouter des aliments</p>
                </div>
              )}
            </div>

            {/* Aperçu nutritionnel de la recette */}
            {recipeIngredients.length > 0 && (() => {
              const totalWeight = recipeIngredients.reduce((sum, i) => sum + i.quantity, 0);
              let totalKcal = 0;
              let totalProtein = 0;
              let totalCarbs = 0;
              let totalFat = 0;

              recipeIngredients.forEach(i => {
                const factor = i.quantity / 100;
                totalKcal += (i.product.kcalPer100g || 0) * factor;
                totalProtein += (i.product.proteinPer100g || 0) * factor;
                totalCarbs += (i.product.carbsPer100g || 0) * factor;
                totalFat += (i.product.fatPer100g || 0) * factor;
              });

              const kcalPer100 = totalWeight > 0 ? Math.round((totalKcal / totalWeight) * 100) : 0;

              return (
                <div className="bg-pink-50/30 border border-pink-100/50 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-pink-700">
                    <span>Aperçu de la recette</span>
                    <span>Poids total : {Math.round(totalWeight)}g</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-white/80 rounded-xl p-2 border border-pink-100">
                      <span className="text-[9px] font-bold text-slate-400 block uppercase">Calories</span>
                      <span className="text-xs font-black text-pink-600">{Math.round(totalKcal)} kcal</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">({kcalPer100}/100g)</span>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2 border border-pink-100">
                      <span className="text-[9px] font-bold text-slate-400 block uppercase">Prot.</span>
                      <span className="text-xs font-black text-orange-600">{totalProtein.toFixed(1)}g</span>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2 border border-pink-100">
                      <span className="text-[9px] font-bold text-slate-400 block uppercase">Gluc.</span>
                      <span className="text-xs font-black text-yellow-600">{totalCarbs.toFixed(1)}g</span>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2 border border-pink-100">
                      <span className="text-[9px] font-bold text-slate-400 block uppercase">Lipi.</span>
                      <span className="text-xs font-black text-indigo-600">{totalFat.toFixed(1)}g</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Moteur de recherche d'ingrédients */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-500">Ajouter un ingrédient</h4>
              
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    value={recipeSearchQuery}
                    onChange={(e) => setRecipeSearchQuery(e.target.value)}
                    placeholder="Rechercher dans l'historique ou favoris..."
                    className="pl-9 rounded-xl h-10 bg-slate-50 border-slate-200"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsScanningForRecipe(true);
                    setIsRecipeModalOpen(false);
                    setIsScannerOpen(true);
                  }}
                  className="h-10 px-3 bg-pink-50 hover:bg-pink-100 border border-pink-100 rounded-xl text-pink-600 font-bold text-xs flex items-center gap-1.5 transition-colors"
                  title="Scanner un ingrédient"
                >
                  <Scan className="w-4 h-4" />
                  <span>Scanner</span>
                </button>
              </div>

              {/* Onglets récents / favoris */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setRecipeSearchTab("recent")}
                  className={cn(
                    "h-8 rounded-lg text-xs font-bold transition-all",
                    recipeSearchTab === "recent"
                      ? "bg-slate-800 text-white shadow-sm"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  )}
                >
                  Récents ({productHistory.length})
                </button>
                <button
                  onClick={() => setRecipeSearchTab("favorites")}
                  className={cn(
                    "h-8 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1",
                    recipeSearchTab === "favorites"
                      ? "bg-yellow-400 text-white shadow-sm"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  )}
                >
                  <Star className={cn("w-3 h-3", recipeSearchTab === "favorites" ? "fill-white" : "")} />
                  Favoris ({favorites.length})
                </button>
              </div>

              {/* Liste filtrée des aliments disponibles */}
              <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
                {recipeFilteredHistory.length > 0 ? (
                  recipeFilteredHistory.map((product, idx) => {
                    const isRecipeItem = !!product.ingredients || product.name.startsWith("[Recette]");
                    return (
                      <div
                        key={product.id ? `recipe-search-${product.id}` : `recipe-search-name-${product.name}-${idx}`}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 hover:border-pink-200 transition-all group"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-700 truncate group-hover:text-pink-600 transition-colors">
                            {product.name}
                          </p>
                          <p className="text-[9px] text-slate-400 font-medium">
                            {product.kcalPer100g} kcal/100g
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {isRecipeItem && (
                            <button
                              type="button"
                              onClick={() => {
                                openRecipeForEdit(product);
                                setRecipeModalActiveTab("create");
                              }}
                              className="p-1.5 rounded-lg bg-pink-50 hover:bg-pink-100 text-pink-600 transition-colors border border-pink-100"
                              title="Modifier cette recette"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => addIngredientToRecipe(product)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-pink-600 hover:text-white text-slate-500 transition-all"
                            title="Ajouter comme ingrédient"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-[10px] text-slate-400 text-center py-4">Aucun aliment trouvé</p>
                )}
              </div>
            </div>
          </div>

              <div className="p-6 border-t bg-white flex gap-3 flex-shrink-0">
                <Button
                  variant="outline"
                  onClick={() => setIsRecipeModalOpen(false)}
                  className="flex-1 rounded-2xl h-12 font-bold"
                >
                  Annuler
                </Button>
                <Button
                  onClick={handleSaveRecipe}
                  disabled={!recipeName.trim() || recipeIngredients.length === 0}
                  className="flex-1 bg-pink-600 hover:bg-pink-700 text-white rounded-2xl h-12 font-extrabold shadow-lg shadow-pink-200/50"
                >
                  Enregistrer la recette
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isProductModalOpen} onOpenChange={setIsProductModalOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-md rounded-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-6 overflow-x-hidden no-scrollbar">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-8">
              <span>Détails du produit</span>
              {scannedProduct && (
                <button
                  type="button"
                  onClick={() => {
                    const productToFav: LoggedProduct = {
                      id: scannedProduct.id || Math.random().toString(36).substr(2, 9),
                      name: tempName || scannedProduct.name || "Produit inconnu",
                      kcalPer100g: Number(tempKcal) || 0,
                      proteinPer100g: Number(tempProtein) || 0,
                      carbsPer100g: Number(tempCarbs) || 0,
                      fatPer100g: Number(tempFat) || 0,
                      quantityGrams: Number(tempQuantity) || 100,
                      imageUrl: scannedProduct.imageUrl
                    };
                    toggleFavorite(productToFav);
                  }}
                  className="p-1 rounded-xl hover:bg-yellow-50 transition-colors flex-shrink-0"
                >
                  <Star
                    className={cn(
                      "w-4.5 h-4.5 transition-colors",
                      favorites.some(p => p.name === (tempName || scannedProduct.name))
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-yellow-300 hover:text-yellow-400 hover:fill-yellow-400"
                    )}
                  />
                </button>
              )}
            </DialogTitle>
          </DialogHeader>
          {scannedProduct && (
            <div className="space-y-5 py-2">
              <div className="flex gap-3 sm:gap-4 items-center bg-slate-50 p-2.5 sm:p-3 rounded-2xl border border-slate-100">
                <div 
                  onClick={() => document.getElementById('product-custom-image-input')?.click()}
                  className="relative w-16 h-16 rounded-xl bg-white p-1 shadow-sm border border-slate-100 flex items-center justify-center overflow-hidden cursor-pointer group flex-shrink-0"
                  title="Ajouter ou modifier la photo"
                >
                  {scannedProduct.imageUrl ? (
                    <img
                      src={scannedProduct.imageUrl}
                      alt=""
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Apple className="w-6 h-6 text-slate-300 group-hover:text-pink-500 transition-colors" />
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-xl">
                    <Plus className="w-5 h-5 text-white" />
                  </div>
                  <input
                    type="file"
                    id="product-custom-image-input"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onloadend = async () => {
                        const base64 = reader.result as string;
                        const compressed = await compressAndResizeImage(base64);
                        
                        setScannedProduct(prev => prev ? { ...prev, imageUrl: compressed } : null);
                        
                        if (scannedProduct.id) {
                          setProductHistory(hist => hist.map(p => p.id === scannedProduct.id ? { ...p, imageUrl: compressed } : p));
                          setFavorites(favs => favs.map(p => p.id === scannedProduct.id ? { ...p, imageUrl: compressed } : p));
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <Input
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    className="font-bold text-base text-slate-800 border-none p-0 h-auto focus-visible:ring-0 mb-1"
                    placeholder="Nom de l'aliment"
                  />
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={tempKcal === 0 ? '' : tempKcal}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        let v = e.target.value.replace(',', '.');
                        if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                        setTempKcal(v === '' ? '' : v);
                      }}
                      onBlur={(e) => { if (e.target.value === '') setTempKcal(0); }}
                      className="h-8 w-16 sm:w-20 text-xs sm:text-sm font-bold border-orange-200 focus:border-orange-500"
                    />
                    <span className="text-xs text-slate-500 font-medium">kcal / 100g</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Valeurs pour 100g</h4>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                  <div className="space-y-1">
                    <Label className="text-[9.5px] sm:text-[11px] font-bold text-blue-600 flex items-center gap-0.5"><Dna className="w-3.5 h-3.5" /> Protéines</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={tempProtein === 0 ? '' : tempProtein}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        let v = e.target.value.replace(',', '.');
                        if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                        setTempProtein(v === '' ? '' : v);
                      }}
                      onBlur={(e) => { if (e.target.value === '') setTempProtein(0); }}
                      className="h-8 sm:h-10 text-[11px] sm:text-sm rounded-xl border-blue-100 focus:border-blue-500 px-1.5 text-center min-w-0 w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[9.5px] sm:text-[11px] font-bold text-yellow-700 flex items-center gap-0.5"><Wheat className="w-3.5 h-3.5" /> Glucides</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={tempCarbs === 0 ? '' : tempCarbs}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        let v = e.target.value.replace(',', '.');
                        if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                        setTempCarbs(v === '' ? '' : v);
                      }}
                      onBlur={(e) => { if (e.target.value === '') setTempCarbs(0); }}
                      className="h-8 sm:h-10 text-[11px] sm:text-sm rounded-xl border-yellow-100 focus:border-yellow-500 px-1.5 text-center min-w-0 w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[9.5px] sm:text-[11px] font-bold text-red-600 flex items-center gap-0.5"><Droplets className="w-3.5 h-3.5" /> Lipides</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={tempFat === 0 ? '' : tempFat}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        let v = e.target.value.replace(',', '.');
                        if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                        setTempFat(v === '' ? '' : v);
                      }}
                      onBlur={(e) => { if (e.target.value === '') setTempFat(0); }}
                      className="h-8 sm:h-10 text-[11px] sm:text-sm rounded-xl border-red-100 focus:border-red-500 px-1.5 text-center min-w-0 w-full"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <Label htmlFor="quantity" className="text-sm font-bold text-slate-700">Quantité consommée (en grammes)</Label>
                <div className="flex items-center gap-4">
                  <div className="relative flex-1">
                    <Input
                      id="quantity"
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={tempQuantity === '' ? '' : tempQuantity}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        let v = e.target.value.replace(',', '.');
                        if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                        setTempQuantity(v === '' ? '' : v);
                      }}
                      onBlur={(e) => { if (e.target.value === '') setTempQuantity(100); }}
                      className="rounded-2xl h-12 text-lg font-bold pr-8 border-slate-200 focus:border-orange-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">g</span>
                  </div>
                  <div className="bg-orange-50 px-4 py-2 rounded-2xl border border-orange-100">
                    <p className="text-[10px] text-orange-600 font-bold uppercase">Total</p>
                    <p className="text-xl font-black text-orange-600 leading-none">
                      {((Number(tempKcal)||0) * (Number(tempQuantity)||0) / 100).toFixed(0)} <span className="text-xs">kcal</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Composition de la recette (Modifiable temporairement) */}
              {tempIngredients.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-slate-100 bg-pink-50/10 p-3 rounded-2xl border border-pink-100/30">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-pink-700 flex items-center gap-1.5">
                      <ChefHat className="w-4 h-4 text-pink-600 animate-pulse" />
                      <span>Composition (Modifiable temporairement)</span>
                    </Label>
                    <span className="text-[9px] text-slate-400 font-bold">Ne modifie pas la recette d'origine</span>
                  </div>
                  
                  <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                    {tempIngredients.map((ing) => (
                      <div key={ing.id} className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-100 shadow-sm">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-700 truncate">{ing.name}</p>
                          <p className="text-[9px] text-slate-400 font-medium">
                            {ing.kcalPer100g} kcal/100g
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={ing.quantity === 0 ? '' : ing.quantity}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              let v = e.target.value.replace(',', '.');
                              if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                              updateTempIngredientQuantity(ing.id, parseInt(v) || 0);
                            }}
                            className="w-14 h-7 text-center rounded-lg border-slate-200 focus-visible:ring-pink-500 text-[10px] font-black p-1"
                          />
                          <span className="text-[10px] text-slate-400 font-medium">g</span>
                          <button
                            type="button"
                            onClick={() => removeTempIngredient(ing.id)}
                            className="p-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Meal selector */}
              {!isScanningForRecipe && (
                <div className="space-y-2 pt-2">
                  <Label className="text-sm font-bold text-slate-700">Ajouter à un repas</Label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {meals.map((meal, idx) => {
                      const MealIcon = ICON_MAP[meal.icon] || Apple;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveMealIndex(idx)}
                          className={cn(
                            "flex flex-col items-center gap-1 p-2 rounded-2xl border-2 transition-all",
                            activeMealIndex === idx
                              ? "border-orange-400 bg-orange-50 shadow-sm"
                              : "border-slate-100 bg-slate-50 hover:border-slate-200"
                          )}
                        >
                          <MealIcon className={cn("w-4.5 h-4.5", meal.color)} />
                          <span className="text-[9px] font-bold text-slate-600 text-center leading-none mt-0.5">{meal.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 pt-1">
                {isScanningForRecipe ? (
                  <Button
                    className="w-full bg-pink-600 hover:bg-pink-700 text-white rounded-2xl h-14 font-extrabold shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                    onClick={() => {
                      const ingredientProduct: LoggedProduct = {
                        id: scannedProduct.id || Math.random().toString(36).substring(2, 9),
                        name: tempName || scannedProduct.name || "Produit inconnu",
                        kcalPer100g: Number(tempKcal) || 0,
                        proteinPer100g: Number(tempProtein) || 0,
                        carbsPer100g: Number(tempCarbs) || 0,
                        fatPer100g: Number(tempFat) || 0,
                        quantityGrams: Number(tempQuantity) || 100,
                        imageUrl: scannedProduct.imageUrl,
                        ingredients: (scannedProduct as any).ingredients
                      };
                      
                      setRecipeIngredients(prev => {
                        const exists = prev.find(i => i.product.name === ingredientProduct.name);
                        if (exists) return prev;
                        return [...prev, {
                          id: Math.random().toString(36).substring(2, 9),
                          product: ingredientProduct,
                          quantity: Number(tempQuantity) || 100
                        }];
                      });

                      setProductHistory(prev => {
                        const filtered = prev.filter(p => p.name !== ingredientProduct.name);
                        return [ingredientProduct, ...filtered].slice(0, 200);
                      });

                      setIsProductModalOpen(false);
                      setIsRecipeModalOpen(true);
                      setIsScanningForRecipe(false);
                    }}
                  >
                    <Plus className="w-5 h-5" />
                    Ajouter à la recette ({tempQuantity}g)
                  </Button>
                ) : (
                  <>
                    <Button
                      className={cn(
                        "w-full text-white rounded-2xl h-14 font-bold text-lg shadow-lg transition-all active:scale-[0.98]",
                        activeMealIndex !== null
                          ? "bg-orange-500 hover:bg-orange-600 shadow-orange-100"
                          : "bg-slate-300 cursor-not-allowed"
                      )}
                      onClick={addProductToMeal}
                      disabled={activeMealIndex === null}
                    >
                      {activeMealIndex !== null
                        ? `Ajouter au ${meals[activeMealIndex]?.title}`
                        : "Choisissez un repas ci-dessus"
                      }
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full border-slate-200 text-slate-600 rounded-2xl h-12 font-bold transition-all active:scale-[0.98]"
                      onClick={addToHistoryOnly}
                    >
                      Ajouter à l'historique uniquement
                    </Button>
                    {((scannedProduct as any).ingredients || (scannedProduct.name && scannedProduct.name.startsWith("[Recette]"))) && (
                      <Button
                        variant="outline"
                        className="w-full border-pink-200 text-pink-600 hover:bg-pink-50 rounded-2xl h-12 font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2 mt-1"
                        onClick={() => {
                          setIsProductModalOpen(false);
                          setReopenProductModalAfterRecipeSave(true);
                          openRecipeForEdit(scannedProduct as any);
                        }}
                      >
                        <ChefHat className="w-4 h-4" />
                        Modifier la recette
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Meal Details View ───────────────────────────────────────────────── */}
      <Dialog open={selectedMealForView !== null} onOpenChange={(open) => {
        if (!open) {
          setSelectedMealForView(null);
          setMealHistorySearch("");
          setMealHistoryTab("recent");
        }
      }}>
        <DialogContent className="sm:max-w-md rounded-3xl h-[80vh] flex flex-col p-0 overflow-hidden">
          {selectedMealForView !== null && (
            <>
              <div className="p-6 bg-slate-50 border-b">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    {meals[selectedMealForView]?.title || "Repas"}
                    {(() => {
                      const iconName = meals[selectedMealForView]?.icon;
                      const MealIcon = ICON_MAP[iconName] || Apple;
                      return <MealIcon className={cn("w-5 h-5", meals[selectedMealForView]?.color)} />;
                    })()}
                  </DialogTitle>
                  <DialogDescription>Liste des aliments consommés</DialogDescription>
                </DialogHeader>
              </div>

              <div
                ref={mealScrollRef}
                className="flex-1 overflow-y-scroll min-h-0 p-6 space-y-8"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Aliments consommés</h4>
                  {meals[selectedMealForView].products.length === 0 ? (
                    <div className="text-center py-6 text-slate-400 bg-slate-50 rounded-2xl border border-dashed">
                      Aucun aliment ajouté.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {meals[selectedMealForView].products.map((product) => (
                        <div key={product.id} className="flex items-center gap-4 bg-white p-3 rounded-2xl shadow-sm border">
                          {product.imageUrl && (
                            <img src={product.imageUrl} alt={product.name} className="w-12 h-12 object-contain rounded-lg bg-slate-50" referrerPolicy="no-referrer" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start">
                              <h4 className="font-bold text-sm truncate">{product.name}</h4>
                              <span className="text-xs font-bold text-orange-600 ml-2">
                                {((product.kcalPer100g * product.quantityGrams) / 100).toFixed(0)} kcal
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <Input
                                type="text"
                                inputMode="decimal"
                                value={product.quantityGrams === 0 ? '' : product.quantityGrams}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  let v = e.target.value.replace(',', '.');
                                  if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                                  updateProductDetail(selectedMealForView, product.id, "quantityGrams", Number(v) || 0);
                                }}
                                className="h-7 w-16 text-xs px-1 rounded-md"
                              />
                              <span className="text-[10px] text-slate-400 font-medium">g</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 mt-2">
                              <div className="space-y-1">
                                <div className="text-[8px] text-blue-600 font-bold">Prot (100g)</div>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={product.proteinPer100g === 0 ? '' : product.proteinPer100g}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => {
                                    let v = e.target.value.replace(',', '.');
                                    if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                                    updateProductDetail(selectedMealForView, product.id, "proteinPer100g", Number(v) || 0);
                                  }}
                                  className="h-6 text-[10px] px-1 rounded-md"
                                />
                              </div>
                              <div className="space-y-1">
                                <div className="text-[8px] text-yellow-700 font-bold">Gluc (100g)</div>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={product.carbsPer100g === 0 ? '' : product.carbsPer100g}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => {
                                    let v = e.target.value.replace(',', '.');
                                    if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                                    updateProductDetail(selectedMealForView, product.id, "carbsPer100g", Number(v) || 0);
                                  }}
                                  className="h-6 text-[10px] px-1 rounded-md"
                                />
                              </div>
                              <div className="space-y-1">
                                <div className="text-[8px] text-red-600 font-bold">Lip (100g)</div>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={product.fatPer100g === 0 ? '' : product.fatPer100g}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => {
                                    let v = e.target.value.replace(',', '.');
                                    if (/^0[0-9]/.test(v)) v = v.replace(/^0+/, '');
                                    updateProductDetail(selectedMealForView, product.id, "fatPer100g", Number(v) || 0);
                                  }}
                                  className="h-6 text-[10px] px-1 rounded-md"
                                />
                              </div>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-slate-300 hover:text-red-500 h-8 w-8"
                            onClick={() => removeProduct(selectedMealForView, product.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* History section avec recherche + onglets */}
                <div className="space-y-3 pt-4 border-t">
                  {/* Search */}
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      value={mealHistorySearch}
                      onChange={(e) => setMealHistorySearch(e.target.value)}
                      placeholder="Rechercher un aliment..."
                      className="pl-9 rounded-xl h-10 bg-slate-50 border-slate-200"
                    />
                  </div>

                  {/* Tabs */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setMealHistoryTab("recent")}
                      className={cn(
                        "h-9 rounded-xl text-sm font-bold transition-all",
                        mealHistoryTab === "recent"
                          ? "bg-indigo-500 text-white shadow-sm"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                      )}
                    >
                      Récents ({productHistory.length})
                    </button>
                    <button
                      onClick={() => setMealHistoryTab("favorites")}
                      className={cn(
                        "h-9 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-1.5",
                        mealHistoryTab === "favorites"
                          ? "bg-yellow-400 text-white shadow-sm"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                      )}
                    >
                      <Star className={cn("w-3.5 h-3.5", mealHistoryTab === "favorites" ? "fill-white" : "")} />
                      Favoris ({favorites.length})
                    </button>
                  </div>

                  {/* Liste filtrée */}
                  {(() => {
                    let items = mealHistoryTab === "favorites"
                      ? favorites
                      : productHistory;
                    if (mealHistorySearch.trim()) {
                      const q = mealHistorySearch.toLowerCase();
                      items = items.filter(p => p.name.toLowerCase().includes(q));
                    }
                    if (items.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
                          <div className="w-12 h-12 bg-slate-50 rounded-full flex items-center justify-center">
                            {mealHistoryTab === "favorites"
                              ? <Star className="w-6 h-6 text-slate-200" />
                              : <History className="w-6 h-6 text-slate-200" />
                            }
                          </div>
                          <p className="text-sm font-bold text-slate-400">
                            {mealHistoryTab === "favorites" ? "Aucun favori" : mealHistorySearch ? "Aucun résultat" : "Historique vide"}
                          </p>
                          <p className="text-xs text-slate-300">
                            {mealHistoryTab === "favorites"
                              ? "Appuyez sur ⭐ pour mettre un produit en favori."
                              : mealHistorySearch ? "Essayez un autre mot-clé." : "Scannez des produits pour les retrouver ici."
                            }
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2">
                        {items.map((product) => (
                          <HistoryItem
                            key={product.id}
                            product={product}
                            onOpen={() => {
                              openProductFromHistory(product, selectedMealForView!);
                              setSelectedMealForView(null);
                            }}
                          />
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="p-6 border-t bg-slate-50">
                <Button
                  className="w-full bg-orange-500 hover:bg-orange-600 rounded-xl h-12 font-bold"
                  onClick={() => {
                    setActiveMealIndex(selectedMealForView);
                    setIsScannerOpen(true);
                    setSelectedMealForView(null);
                  }}
                >
                  <Scan className="w-4 h-4 mr-2" />
                  Scanner un autre produit
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Weight Modal ──────────────────────────────────────────────────── */}
      <Dialog open={isWeightModalOpen} onOpenChange={setIsWeightModalOpen}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-emerald-500" />
              Enregistrer mon poids
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-5 py-4">

            {/* Sélecteur de date */}
            <div className="space-y-2">
              <Label className="text-sm font-bold text-slate-500">Date</Label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setTempWeightDate(format(new Date(), "yyyy-MM-dd"))}
                  className={`h-9 rounded-xl text-xs font-bold transition-all border-2 ${
                    tempWeightDate === format(new Date(), "yyyy-MM-dd")
                      ? "bg-emerald-500 text-white border-emerald-500"
                      : "bg-slate-50 text-slate-500 border-slate-200 hover:border-emerald-300"
                  }`}
                >
                  Aujourd'hui
                </button>
                <button
                  onClick={() => setTempWeightDate(format(subDays(new Date(), 1), "yyyy-MM-dd"))}
                  className={`h-9 rounded-xl text-xs font-bold transition-all border-2 ${
                    tempWeightDate === format(subDays(new Date(), 1), "yyyy-MM-dd")
                      ? "bg-emerald-500 text-white border-emerald-500"
                      : "bg-slate-50 text-slate-500 border-slate-200 hover:border-emerald-300"
                  }`}
                >
                  Hier
                </button>
                <button
                  onClick={() => setTempWeightDate(format(subDays(new Date(), 2), "yyyy-MM-dd"))}
                  className={`h-9 rounded-xl text-xs font-bold transition-all border-2 ${
                    tempWeightDate === format(subDays(new Date(), 2), "yyyy-MM-dd")
                      ? "bg-emerald-500 text-white border-emerald-500"
                      : "bg-slate-50 text-slate-500 border-slate-200 hover:border-emerald-300"
                  }`}
                >
                  Avant-hier
                </button>
              </div>
              <Input
                type="date"
                value={tempWeightDate}
                onChange={(e) => setTempWeightDate(e.target.value)}
                className="rounded-xl h-10 text-sm text-slate-600"
              />
            </div>

            {/* Poids */}
            <div className="space-y-2">
              <Label className="text-sm font-bold text-slate-500">Poids (kg)</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder={String(profile.currentWeight)}
                value={tempWeightInput === 0 ? '' : tempWeightInput}
                onChange={(e) => { const v = e.target.value.replace(',', '.'); setTempWeightInput(v === '' ? '' : v); }}
                className="rounded-xl text-2xl font-black h-14 text-center"
                autoFocus
              />
              <p className="text-xs text-slate-400 text-center">
                Objectif : {profile.goalWeight} kg · Écart : {Math.abs(Number(tempWeightInput || profile.currentWeight) - profile.goalWeight).toFixed(1)} kg
              </p>
            </div>

            <Button
              className="w-full bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl h-14 font-bold text-lg shadow-lg shadow-emerald-200"
              onClick={() => {
                const w = parseFloat(String(tempWeightInput));
                if (!isNaN(w) && w > 0) {
                  logWeight(w, tempWeightDate);
                  setIsWeightModalOpen(false);
                }
              }}
              disabled={!tempWeightInput || isNaN(parseFloat(String(tempWeightInput)))}
            >
              Enregistrer le {format(parseISO(tempWeightDate), "d MMM", { locale: fr })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Activity Modal ──────────────────────────────────────────────────── */}
      <Dialog open={isActivityModalOpen} onOpenChange={setIsActivityModalOpen}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ActivityIcon className="w-5 h-5 text-blue-500" />
              Ajouter un exercice
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <Label className="text-sm font-bold text-slate-500">Calories brûlées (kcal)</Label>
              <Input
                type="number"
                placeholder="0"
                value={tempActivityKcal || ""}
                onChange={(e) => {
                  setTempActivityKcal(Number(e.target.value));
                  if (!tempActivityName) setTempActivityName("Exercice");
                }}
                className="rounded-xl text-lg font-bold"
                autoFocus
              />
            </div>
            <Button
              className="w-full bg-blue-600 hover:bg-blue-700 text-white rounded-2xl h-14 font-bold text-lg shadow-lg shadow-blue-200"
              onClick={addActivity}
              disabled={tempActivityKcal <= 0}
            >
              Enregistrer l'activité
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Gemini AI Modal ─────────────────────────────────────────────────── */}
      <Dialog open={isGeminiModalOpen} onOpenChange={(open) => {
        setIsGeminiModalOpen(open);
        if (!open) {
          handleResetGemini();
        }
      }}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-3xl p-6 overflow-hidden max-h-[90vh] flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-800">
              <Sparkles className="w-5 h-5 text-violet-600 animate-pulse" />
              Estimation de repas par IA
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Déterminez instantanément les calories de vos plats grâce à l'intelligence artificielle.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto pr-1 py-4 -mr-1">
            {!getActiveApiKey() ? (
              <div className="space-y-4 py-1">
                <div className="bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 rounded-3xl p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
                  <div className="space-y-1">
                    <h4 className="font-extrabold text-amber-800 dark:text-amber-200 text-sm">Clé API requise</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Choisissez votre fournisseur d'IA (Gemini, ChatGPT ou Mistral) et renseignez votre clé pour activer l'analyse instantanée de plats.
                    </p>
                  </div>
                </div>

                {/* Choix du provider */}
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
                  {(["gemini", "openai", "mistral"] as AiProvider[]).map((pId) => {
                    const pMeta = AI_PROVIDERS[pId];
                    const isSelected = aiProvider === pId;
                    return (
                      <button
                        key={pId}
                        type="button"
                        onClick={() => {
                          setAiProvider(pId);
                          setTempModalApiKey(getActiveApiKey(pId));
                        }}
                        className={cn(
                          "py-2 px-1 rounded-xl text-center text-xs transition-all flex flex-col items-center",
                          isSelected
                            ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-extrabold shadow-sm"
                            : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                        )}
                      >
                        <span className="text-[11px] font-bold">{pMeta.shortName}</span>
                        <span className="text-[8.5px] opacity-75">{pId === "mistral" ? "🇫🇷 Mistral" : pId === "openai" ? "ChatGPT" : "Gratuit"}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Info sur comment obtenir la clé */}
                {(() => {
                  const pMeta = AI_PROVIDERS[aiProvider];
                  const currentModel = getActiveModel(aiProvider);
                  return (
                    <div className="space-y-4">
                      <div className={cn("rounded-2xl p-3 border flex items-start gap-2.5", pMeta.colorTheme.activeBg, pMeta.colorTheme.border)}>
                        <Zap className={cn("w-4 h-4 mt-0.5 flex-shrink-0", pMeta.colorTheme.text)} />
                        <div className="space-y-0.5">
                          <p className={cn("text-xs font-black", pMeta.colorTheme.text)}>
                            Comment obtenir une clé pour {pMeta.name} ?
                          </p>
                          <p className="text-[10px] text-slate-500 leading-normal">
                            {pMeta.description}
                          </p>
                          <a 
                            href={pMeta.keyConsoleUrl} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className={cn("text-[10px] font-bold hover:underline inline-flex items-center gap-1 mt-1", pMeta.colorTheme.text)}
                          >
                            Créer ma clé API sur {pMeta.keyConsoleName} →
                          </a>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">
                          Collez votre clé API {pMeta.shortName}
                        </Label>
                        <div className="relative">
                          <Input
                            type="password"
                            placeholder={pMeta.keyPlaceholder}
                            value={tempModalApiKey}
                            onChange={(e) => setTempModalApiKey(e.target.value.trim())}
                            className="rounded-xl pr-10 font-mono text-sm border-slate-200 focus-visible:ring-violet-500 h-11"
                          />
                          {tempModalApiKey && (
                            <button
                              onClick={() => setTempModalApiKey("")}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                              type="button"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 text-violet-600" />
                            Modèle sélectionné
                          </Label>
                          <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", pMeta.colorTheme.badgeBg, pMeta.colorTheme.badgeText)}>
                            {currentModel}
                          </span>
                        </div>
                        <div className={cn("grid gap-1.5", pMeta.models.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
                          {pMeta.models.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                if (aiProvider === "gemini") setGeminiModel(m.id);
                                else if (aiProvider === "openai") setOpenAiModel(m.id);
                                else if (aiProvider === "mistral") setMistralModel(m.id);
                              }}
                              className={cn(
                                "text-left p-1.5 rounded-xl border text-[10px] transition-all",
                                currentModel === m.id
                                  ? cn("font-bold", pMeta.colorTheme.border, pMeta.colorTheme.activeBg, pMeta.colorTheme.text)
                                  : "border-slate-200 text-slate-600 bg-white"
                              )}
                            >
                              <span className="font-bold block truncate">{m.label}</span>
                              <span className="text-[8.5px] text-slate-400 leading-tight block">{m.tag}</span>
                            </button>
                          ))}
                        </div>
                        {aiProvider === "gemini" && (
                          <div className="space-y-1.5 pt-2">
                            <div className="flex items-center justify-between">
                              <Label className="text-[11px] font-bold text-slate-500">Niveau de réflexion</Label>
                              <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", pMeta.colorTheme.badgeBg, pMeta.colorTheme.badgeText)}>
                                {GEMINI_THINKING_LEVELS.find(l => l.id === geminiThinkingLevel)?.label || geminiThinkingLevel}
                              </span>
                            </div>
                            <div className="grid grid-cols-5 gap-1">
                              {GEMINI_THINKING_LEVELS.map((lvl) => (
                                <button
                                  key={lvl.id}
                                  type="button"
                                  onClick={() => setGeminiThinkingLevel(lvl.id)}
                                  className={cn(
                                    "py-1.5 px-1 rounded-xl border text-[10px] font-bold transition-all",
                                    geminiThinkingLevel === lvl.id
                                      ? cn(pMeta.colorTheme.border, pMeta.colorTheme.activeBg, pMeta.colorTheme.text)
                                      : "border-slate-200 text-slate-500 bg-white"
                                  )}
                                >
                                  {lvl.shortLabel}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <Button 
                        onClick={() => {
                          if (tempModalApiKey.trim()) {
                            if (aiProvider === "gemini") setGeminiApiKey(tempModalApiKey.trim());
                            else if (aiProvider === "openai") setOpenAiApiKey(tempModalApiKey.trim());
                            else if (aiProvider === "mistral") setMistralApiKey(tempModalApiKey.trim());
                          }
                        }}
                        disabled={!tempModalApiKey.trim()}
                        className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold rounded-2xl h-12 mt-2 transition-all shadow-md shadow-violet-500/20"
                      >
                        <Save className="w-4 h-4 mr-2" />
                        Enregistrer la clé et continuer
                      </Button>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <>
                {!geminiImage && !isGeminiLoading && !geminiError && (
                  <div className="flex items-center justify-between bg-violet-50/70 border border-violet-100 rounded-2xl px-3 py-2 mb-3 text-xs">
                    <div className="flex items-center gap-1.5 text-violet-800 font-medium">
                      <Cpu className="w-3.5 h-3.5 text-violet-600" />
                      <span className="text-[11px] text-slate-500">Moteur IA :</span>
                      <span className="font-bold text-violet-900 text-[11px]">
                        {aiProvider === "gemini"
                          ? `Gemini Helium · ${GEMINI_THINKING_LEVELS.find(l => l.id === geminiThinkingLevel)?.shortLabel || geminiThinkingLevel}`
                          : `${AI_PROVIDERS[aiProvider].shortName} (${getActiveModel()})`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsGeminiModalOpen(false);
                        setView("profile");
                      }}
                      className="text-[10px] font-bold text-violet-600 hover:text-violet-800 hover:underline bg-white px-2 py-0.5 rounded-lg border border-violet-200 shadow-2xs"
                    >
                      Changer
                    </button>
                  </div>
                )}
                {!geminiImage && !isGeminiLoading && !geminiError && (
              <div 
                onClick={() => document.getElementById('gemini-image-input')?.click()}
                className="relative group overflow-hidden border-2 border-dashed border-violet-200 hover:border-violet-400 bg-gradient-to-br from-violet-50/40 to-indigo-50/30 hover:from-violet-50/80 hover:to-indigo-50/60 transition-all duration-300 rounded-[2rem] p-10 text-center cursor-pointer flex flex-col items-center justify-center gap-4 shadow-sm"
              >
                <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-violet-100/80 text-violet-600 group-hover:scale-110 transition-transform duration-300 shadow-inner">
                  <Sparkles className="w-8 h-8 animate-pulse" />
                  <div className="absolute inset-0 rounded-2xl border border-violet-300 opacity-0 group-hover:opacity-100 transition-opacity duration-300 scale-105" />
                </div>
                <div className="space-y-1">
                  <span className="block font-black text-slate-700 text-base group-hover:text-violet-700 transition-colors">
                    Prendre une photo ou importer
                  </span>
                  <span className="block text-xs font-medium text-slate-400 max-w-[240px] mx-auto leading-relaxed">
                    Prenez une photo de votre plat en direct ou choisissez une image depuis votre galerie
                  </span>
                </div>
                <input 
                  type="file" 
                  id="gemini-image-input" 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                  onChange={handleGeminiFileChange}
                />
              </div>
            )}

            {isGeminiLoading && (
              <div className="flex flex-col items-center justify-center py-10 px-4 space-y-6">
                <div className="relative w-28 h-28 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-violet-500/10 animate-ping duration-1000" />
                  <div className="absolute inset-2 rounded-full bg-indigo-500/10 animate-pulse duration-700" />
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-200 relative z-10">
                    <Sparkles className="w-8 h-8 animate-spin" style={{ animationDuration: '3s' }} />
                  </div>
                </div>
                <div className="space-y-2 text-center max-w-xs">
                  <h4 className="font-extrabold text-slate-700 dark:text-slate-200 text-lg">{AI_PROVIDERS[aiProvider].shortName} analyse votre assiette...</h4>
                  <p className="text-xs text-slate-400 animate-pulse">
                    Identification de la nourriture et estimation des macronutriments en cours.
                  </p>
                </div>
              </div>
            )}

            {geminiError && (
              <div className="bg-red-50 border-2 border-red-100 rounded-3xl p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-500 flex items-center justify-center mx-auto">
                  <X className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-red-800">Une erreur est survenue</h4>
                  <p className="text-xs text-red-600/90">{geminiError}</p>
                </div>
                <Button 
                  onClick={handleResetGemini}
                  className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-6 h-10 font-bold text-sm shadow-md shadow-red-100 w-full"
                >
                  Réessayer
                </Button>
              </div>
            )}

            {geminiImage && !isGeminiLoading && !geminiError && (
              <div className="space-y-6">
                {/* Visual row */}
                <div className="flex items-center gap-4 bg-slate-50/50 p-3 rounded-2xl border border-slate-100">
                  <img 
                    src={geminiImage} 
                    alt="Repas" 
                    className="w-16 h-16 rounded-xl object-cover border-2 border-white shadow-md shadow-slate-200 flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <Label className="text-[10px] font-bold text-violet-500 uppercase tracking-wider block mb-0.5">Aliment estimé</Label>
                    <textarea 
                      value={geminiName}
                      onChange={(e) => setGeminiName(e.target.value)}
                      placeholder="Nom de l'aliment"
                      rows={2}
                      className="w-full resize-none border-none bg-transparent font-extrabold text-slate-800 text-base p-0 focus:outline-none focus:ring-0 rounded-none shadow-none leading-snug h-12"
                    />
                  </div>
                </div>

                {/* Grid inputs for portion & general calories */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-500">Portion (g)</Label>
                    <Input 
                      type="text"
                      inputMode="decimal"
                      value={geminiWeight}
                      onChange={(e) => {
                        const val = e.target.value.replace(',', '.');
                        setGeminiWeight(val);
                      }}
                      placeholder="150"
                      className="rounded-xl h-11 border-slate-200 focus-visible:ring-violet-500 font-extrabold text-slate-700"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-500">Calories (kcal/100g)</Label>
                    <Input 
                      type="text"
                      inputMode="decimal"
                      value={geminiKcal}
                      onChange={(e) => {
                        const val = e.target.value.replace(',', '.');
                        setGeminiKcal(val);
                      }}
                      placeholder="120"
                      className="rounded-xl h-11 border-slate-200 focus-visible:ring-violet-500 font-extrabold text-slate-700"
                    />
                  </div>
                </div>

                {/* Macronutrient breakdown */}
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-slate-500 block">Macronutriments (pour 100g)</Label>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-orange-50/30 border border-orange-100 rounded-2xl p-3 text-center space-y-1">
                      <span className="text-[10px] font-black text-orange-600 uppercase tracking-wider block">Protéines</span>
                      <Input 
                        type="text"
                        inputMode="decimal"
                        value={geminiProtein}
                        onChange={(e) => {
                          const val = e.target.value.replace(',', '.');
                          setGeminiProtein(val);
                        }}
                        placeholder="0"
                        className="h-8 border-none bg-transparent focus-visible:ring-0 text-center font-extrabold text-slate-800 text-sm p-0 shadow-none"
                      />
                    </div>
                    <div className="bg-yellow-50/30 border border-yellow-100 rounded-2xl p-3 text-center space-y-1">
                      <span className="text-[10px] font-black text-yellow-600 uppercase tracking-wider block">Glucides</span>
                      <Input 
                        type="text"
                        inputMode="decimal"
                        value={geminiCarbs}
                        onChange={(e) => {
                          const val = e.target.value.replace(',', '.');
                          setGeminiCarbs(val);
                        }}
                        placeholder="0"
                        className="h-8 border-none bg-transparent focus-visible:ring-0 text-center font-extrabold text-slate-800 text-sm p-0 shadow-none"
                      />
                    </div>
                    <div className="bg-red-50/30 border border-red-100 rounded-2xl p-3 text-center space-y-1">
                      <span className="text-[10px] font-black text-red-600 uppercase tracking-wider block">Lipides</span>
                      <Input 
                        type="text"
                        inputMode="decimal"
                        value={geminiFat}
                        onChange={(e) => {
                          const val = e.target.value.replace(',', '.');
                          setGeminiFat(val);
                        }}
                        placeholder="0"
                        className="h-8 border-none bg-transparent focus-visible:ring-0 text-center font-extrabold text-slate-800 text-sm p-0 shadow-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Meal Selector */}
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-slate-500 block">Intégrer au repas</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { index: 0, title: "Petit-déj", icon: Croissant, color: "text-orange-500", bg: "bg-orange-50", activeBg: "bg-orange-500 text-white border-orange-500" },
                      { index: 1, title: "Déjeuner", icon: Sun, color: "text-yellow-500", bg: "bg-yellow-50", activeBg: "bg-yellow-500 text-white border-yellow-500" },
                      { index: 2, title: "Dîner", icon: Moon, color: "text-indigo-500", bg: "bg-indigo-50", activeBg: "bg-indigo-500 text-white border-indigo-500" },
                      { index: 3, title: "En-cas", icon: Apple, color: "text-red-500", bg: "bg-red-50", activeBg: "bg-red-500 text-white border-red-500" }
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const isSelected = geminiSelectedMealIndex === opt.index;
                      return (
                        <button
                          key={opt.index}
                          type="button"
                          onClick={() => setGeminiSelectedMealIndex(opt.index)}
                          className={`h-11 rounded-2xl text-xs font-extrabold transition-all border-2 flex items-center justify-center gap-2 ${
                            isSelected
                              ? opt.activeBg
                              : `bg-slate-50 border-slate-200/80 hover:border-slate-300 text-slate-500`
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${isSelected ? 'text-white' : opt.color}`} />
                          {opt.title}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex gap-3 pt-2">
                  <Button 
                    type="button"
                    onClick={handleResetGemini}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-2xl h-12 font-bold transition-colors"
                  >
                    Recommencer
                  </Button>
                  <Button 
                    type="button"
                    onClick={handleGeminiSave}
                    disabled={!geminiName.trim() || isNaN(parseFloat(String(geminiWeight))) || parseFloat(String(geminiWeight)) <= 0}
                    className="flex-1 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-2xl h-12 font-extrabold shadow-lg shadow-violet-200/70"
                  >
                    Valider & Ajouter
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
        </DialogContent>
      </Dialog>

      {/* ─── Dock de Navigation Ergonomique (Bas d'écran) ────────────────────── */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-0 right-0 z-40 px-4 pb-4 pt-2 pointer-events-none"
      >
        <div className="max-w-md mx-auto bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl rounded-3xl px-2 py-1.5 flex items-center justify-around pointer-events-auto">
          {/* 1. Journal (Dashboard) */}
          <button
            type="button"
            onClick={() => setView("dashboard")}
            className={cn(
              "flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all",
              view === "dashboard" && !isHistoryOpen && !isRecipeModalOpen
                ? "text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/20 font-extrabold"
                : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-semibold"
            )}
          >
            <Utensils className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Journal</span>
          </button>

          {/* 2. Favoris & Historique (remplace l'ancien bouton haut-gauche) */}
          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            className={cn(
              "relative flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all",
              isHistoryOpen
                ? "text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/20 font-extrabold"
                : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-semibold"
            )}
          >
            <History className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Aliments</span>
            {favorites.length > 0 && (
              <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>

          {/* 3. Bouton central : Scanner / Recherche */}
          <button
            type="button"
            onClick={() => {
              setIsScanningForRecipe(false);
              setIsScannerOpen(true);
            }}
            className="flex flex-col items-center justify-center -mt-5 bg-gradient-to-tr from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white w-14 h-14 rounded-2xl shadow-lg shadow-indigo-500/30 border-4 border-white dark:border-slate-900 transition-transform active:scale-95"
            title="Scanner un code-barres ou chercher un aliment"
          >
            <Camera className="w-6 h-6" />
          </button>

          {/* 4. Recettes */}
          <button
            type="button"
            onClick={() => {
              setRecipeName("");
              setRecipeIngredients([]);
              setRecipeSearchQuery("");
              setRecipeImageUrl("");
              setEditingRecipeId(null);
              setIsRecipeModalOpen(true);
            }}
            className={cn(
              "flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all",
              isRecipeModalOpen
                ? "text-pink-600 dark:text-pink-400 bg-pink-50/80 dark:bg-pink-500/20 font-extrabold"
                : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-semibold"
            )}
          >
            <ChefHat className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Recettes</span>
          </button>

          {/* 5. Profil & Réglages (remplace l'ancien bouton haut-droite) */}
          <button
            type="button"
            onClick={() => setView(view === "dashboard" ? "profile" : "dashboard")}
            className={cn(
              "flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all",
              view === "profile"
                ? "text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/20 font-extrabold"
                : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-semibold"
            )}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Réglages</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
