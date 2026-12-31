"use client";

import { useQuery } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Gift,
  Heart,
  LayoutGrid,
  List,
  Menu,
  Mountain,
  Plane,
  Search,
  ShoppingBag,
  ShoppingCart,
  Tag,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { publishedProductListQuery } from "@/shared/api/product.queries";
import {
  PRODUCT_BADGE_LABELS,
  type Product,
} from "@/shared/api/product.schema";

const ALL_CATEGORIES = "全部分類";
const SORT_OPTIONS = ["熱門優先", "價格低到高", "價格高到低"] as const;
const FAVORITES_STORAGE_KEY = "taipei-pick:favorites:v1";

type SortOption = (typeof SORT_OPTIONS)[number];
type ViewMode = "grid" | "list";

const PRICE_FORMATTER = new Intl.NumberFormat("zh-TW");

// 台幣以整數顯示；篩選與顯示共用同一個取整結果，兩者才不會對不上。
function roundPrice(price: number): number {
  return Math.round(price);
}

function formatPrice(price: number): string {
  return PRICE_FORMATTER.format(roundPrice(price));
}

type PriceRange = {
  label: string;
  match: (product: Product) => boolean;
};

// 依「最低報價 / 起價」分級，與卡片的「NT$ xxx 起」一致。
const PRICE_RANGES: PriceRange[] = [
  { label: "價格範圍", match: () => true },
  {
    label: "NT$100 以下",
    match: (product) => roundPrice(product.minPrice) <= 100,
  },
  {
    label: "NT$101–300",
    match: (product) =>
      roundPrice(product.minPrice) > 100 && roundPrice(product.minPrice) <= 300,
  },
  {
    label: "NT$301–500",
    match: (product) =>
      roundPrice(product.minPrice) > 300 && roundPrice(product.minPrice) <= 500,
  },
  {
    label: "NT$501 以上",
    match: (product) => roundPrice(product.minPrice) > 500,
  },
];

// 六個快捷圖示：點擊後依商品標籤篩選（「客製禮贈」改依 customizable）。
type Highlight = {
  label: string;
  icon: typeof Plane;
  match: (product: Product) => boolean;
};

const hasTag = (label: string) => (product: Product) =>
  product.tags.includes(label);

const HIGHLIGHTS: Highlight[] = [
  { label: "旅行必備", icon: Plane, match: hasTag("旅行必備") },
  { label: "行李收納", icon: BriefcaseBusiness, match: hasTag("行李收納") },
  { label: "台北特色", icon: Gift, match: hasTag("台北特色") },
  { label: "戶外探索", icon: Mountain, match: hasTag("戶外探索") },
  { label: "旅行配件", icon: Camera, match: hasTag("旅行配件") },
  { label: "客製禮贈", icon: Tag, match: (product) => product.customizable },
];

const CUSTOM_FILTER_ALL = "可客製化";
const CUSTOM_FILTER_ONLY = "僅看可客製";

const FAVORITES_EVENT = "taipei-pick:favorites-change";
const EMPTY_FAVORITES = "[]";

// 收藏資料放在 localStorage；用 useSyncExternalStore 訂閱，
// 可避免在 effect 內同步 setState，也能讓多個分頁同步。
function subscribeFavorites(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(FAVORITES_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(FAVORITES_EVENT, callback);
  };
}

function readFavorites(): string {
  try {
    return (
      window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? EMPTY_FAVORITES
    );
  } catch {
    return EMPTY_FAVORITES;
  }
}

function readServerFavorites(): string {
  return EMPTY_FAVORITES;
}

function parseFavorites(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function SelectBox({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="tp-select">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" />
    </div>
  );
}

function ProductCard({
  product,
  isFavorite,
  onToggleFavorite,
  onOpenInquiry,
}: {
  product: Product;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onOpenInquiry: (product: Product) => void;
}) {
  return (
    <article className="tp-card">
      <div className="tp-card-media">
        {/* 商品圖片可能是後台上傳的 data: URL，無法預先設定 Next Image 的寬高及遠端網域。 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={product.imageUrl}
          alt={product.name}
          loading="lazy"
          decoding="async"
        />
        <span className={`tp-badge is-${product.badge}`}>
          {product.badge === "none"
            ? product.category
            : PRODUCT_BADGE_LABELS[product.badge]}
        </span>
        <button
          type="button"
          className={`tp-favorite${isFavorite ? " is-active" : ""}`}
          aria-label={`${isFavorite ? "取消收藏" : "加入收藏"}：${product.name}`}
          aria-pressed={isFavorite}
          onClick={() => onToggleFavorite(product.id)}
        >
          <Heart size={19} fill={isFavorite ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="tp-card-body">
        <h2>{product.name}</h2>
        <p className="tp-description">{product.description}</p>
        <div className="tp-chips">
          {product.tags.slice(0, 3).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        <div className="tp-card-footer">
          <div className="tp-price">
            <div className="tp-price-line">
              <strong>NT${formatPrice(product.minPrice)}</strong>
              <span>起</span>
            </div>
            <small>依數量／規格另行報價</small>
          </div>
          <button
            type="button"
            className={`tp-inquiry-button${product.featured ? " is-featured" : ""}`}
            onClick={() => onOpenInquiry(product)}
          >
            <ShoppingBag size={16} aria-hidden="true" />
            查看商品與詢價
          </button>
        </div>
      </div>
    </article>
  );
}

function InquiryDialog({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  const inquiryText = `您好，我想詢問以下商品：\n商品：${product.name}\n參考起價：NT$${formatPrice(product.minPrice)}\n預計數量：\n需求規格／客製內容：\n希望交期：\n聯絡方式：`;
  const [text, setText] = useState(inquiryText);

  useEffect(() => {
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), textarea:not([disabled]), a[href], input:not([disabled])",
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const copyInquiry = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <div className="tp-modal-overlay">
      <button
        type="button"
        className="tp-modal-backdrop"
        onClick={onClose}
        aria-label="關閉商品資訊"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tp-inquiry-title"
        aria-describedby="tp-inquiry-description"
        className="tp-dialog"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="tp-dialog-close"
          onClick={onClose}
          aria-label="關閉"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <p className="tp-dialog-eyebrow">商品資訊與詢價範本</p>
        <h2 id="tp-inquiry-title">{product.name}</h2>
        <p id="tp-inquiry-description">{product.description}</p>
        <p className="tp-dialog-price">
          參考起價 NT${formatPrice(product.minPrice)}，最高參考價 NT$
          {formatPrice(product.maxPrice)}
        </p>
        <label className="tp-inquiry-label" htmlFor="tp-inquiry-text">
          詢價內容（可自行修改複製後的文字）
        </label>
        <textarea
          id="tp-inquiry-text"
          rows={7}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setCopyStatus("idle");
          }}
        />
        <p className="tp-dialog-note">
          目前尚未串接詢價送出服務；請複製以上範本，透過你既有的聯絡管道送出。
        </p>
        <button type="button" className="tp-copy-button" onClick={copyInquiry}>
          {copyStatus === "copied" ? <Check size={17} /> : <Copy size={17} />}
          {copyStatus === "copied" ? "已複製詢價內容" : "複製詢價內容"}
        </button>
        {copyStatus === "failed" && (
          <p role="status">複製失敗，請手動選取上方文字。</p>
        )}
      </div>
    </div>
  );
}

export function TravelItemsPage() {
  const {
    data: products = [],
    isLoading,
    isError,
    refetch,
  } = useQuery(publishedProductListQuery());
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [sort, setSort] = useState<SortOption>("熱門優先");
  const [priceIndex, setPriceIndex] = useState("0");
  const [view, setView] = useState<ViewMode>("grid");
  const [menuOpen, setMenuOpen] = useState(false);
  const [customFilter, setCustomFilter] = useState(CUSTOM_FILTER_ALL);
  const [activeHighlight, setActiveHighlight] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const inquiryTriggerRef = useRef<HTMLButtonElement | null>(null);

  const favoritesRaw = useSyncExternalStore(
    subscribeFavorites,
    readFavorites,
    readServerFavorites,
  );
  const favoriteIds = useMemo(
    () => parseFavorites(favoritesRaw),
    [favoritesRaw],
  );
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  // 已下架的商品仍保留在收藏紀錄，但不計入目前顯示的數量。
  const favoriteCount = products.filter((product) =>
    favoriteSet.has(product.id),
  ).length;

  const toggleFavorite = (id: string) => {
    // 以 storage 的最新內容為基礎，避免蓋掉其他分頁剛存的收藏。
    const others = parseFavorites(readFavorites()).filter(
      (item) => item !== id,
    );
    const updated = favoriteSet.has(id) ? others : [...others, id];
    try {
      window.localStorage.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify(updated),
      );
      window.dispatchEvent(new Event(FAVORITES_EVENT));
    } catch {
      // 瀏覽器禁用 storage 時無法保存收藏。
    }
  };

  const categories = useMemo(
    () => [
      ALL_CATEGORIES,
      ...Array.from(new Set(products.map((product) => product.category))),
    ],
    [products],
  );

  const visible = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase("zh-TW");
    const range = PRICE_RANGES[Number(priceIndex)] ?? PRICE_RANGES[0];
    const highlight = HIGHLIGHTS.find((item) => item.label === activeHighlight);
    return products
      .filter(
        (product) =>
          (category === ALL_CATEGORIES || product.category === category) &&
          range.match(product) &&
          (customFilter !== CUSTOM_FILTER_ONLY || product.customizable) &&
          (!highlight || highlight.match(product)) &&
          (!favoritesOnly || favoriteSet.has(product.id)) &&
          (!keyword ||
            [
              product.name,
              product.description,
              product.category,
              ...product.tags,
            ]
              .join(" ")
              .toLocaleLowerCase("zh-TW")
              .includes(keyword)),
      )
      .sort((a, b) => {
        if (sort === "價格低到高") return a.minPrice - b.minPrice;
        if (sort === "價格高到低") return b.minPrice - a.minPrice;
        return (
          Number(b.featured) - Number(a.featured) ||
          b.updatedAt.localeCompare(a.updatedAt)
        );
      });
  }, [
    products,
    query,
    category,
    sort,
    priceIndex,
    customFilter,
    activeHighlight,
    favoritesOnly,
    favoriteSet,
  ]);

  // 固定函式身分：InquiryDialog 的 effect 依賴它，避免每次重繪都重新聚焦。
  const closeDialog = useCallback(() => {
    setSelectedProduct(null);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => inquiryTriggerRef.current?.focus());
    } else {
      inquiryTriggerRef.current?.focus();
    }
  }, []);

  const openInquiry = (product: Product) => {
    // 保留使用者原本按的按鈕，關閉視窗後將焦點還回去。
    inquiryTriggerRef.current =
      document.activeElement as HTMLButtonElement | null;
    setSelectedProduct(product);
  };

  return (
    <main className="tp-page">
      <header className="tp-header">
        <div className="tp-header-inner">
          <button
            type="button"
            className="tp-icon-button tp-menu-button"
            aria-label={menuOpen ? "關閉選單" : "開啟選單"}
            aria-expanded={menuOpen}
            aria-controls="tp-mobile-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>

          <Link
            className="tp-logo"
            href="/travel-items"
            aria-label="Taipei Pick 首頁"
          >
            <span>
              <strong>Taipei Pick</strong>
              <small>CURATED TRAVEL GOODS</small>
            </span>
          </Link>

          <nav className="tp-primary-nav" aria-label="主導覽">
            <Link href="/travel-items" aria-current="page">
              旅行小物
            </Link>
            <Link href="#custom-gifts">客製禮贈品</Link>
            <Link href="/articles">旅行靈感</Link>
            <Link href="#about-us">關於我們</Link>
          </nav>

          <label className="tp-header-search">
            <span className="tp-visually-hidden">搜尋旅行小物</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜尋旅行小物…"
            />
            <Search size={20} aria-hidden="true" />
          </label>

          <div className="tp-header-actions">
            <Link
              className="tp-login"
              href="/admin/login"
              aria-label="前往後台管理登入"
            >
              <UserRound size={20} aria-hidden="true" />
              <span>登入</span>
            </Link>
            <button
              type="button"
              className={`tp-icon-button tp-header-favorite${favoritesOnly ? " is-active" : ""}`}
              aria-label={favoritesOnly ? "顯示全部商品" : "只看我的收藏"}
              aria-pressed={favoritesOnly}
              onClick={() => setFavoritesOnly((value) => !value)}
            >
              <Heart size={22} fill={favoritesOnly ? "currentColor" : "none"} />
              {favoriteCount > 0 && <sup>{favoriteCount}</sup>}
            </button>
            <span className="tp-cart" aria-label="詢價車尚未啟用，目前 0 件">
              <ShoppingCart size={23} aria-hidden="true" />
              <b>0</b>
            </span>
            <span className="tp-locale">
              繁體中文 / TWD <ChevronDown size={15} />
            </span>
          </div>
        </div>

        <nav
          id="tp-mobile-nav"
          className={`tp-mobile-nav${menuOpen ? " is-open" : ""}`}
          aria-label="展開導覽"
          hidden={!menuOpen}
        >
          <Link href="/travel-items" onClick={() => setMenuOpen(false)}>
            旅行小物
          </Link>
          <Link href="#custom-gifts" onClick={() => setMenuOpen(false)}>
            客製禮贈品
          </Link>
          <Link href="/articles" onClick={() => setMenuOpen(false)}>
            旅行靈感
          </Link>
          <Link href="#about-us" onClick={() => setMenuOpen(false)}>
            關於我們
          </Link>
        </nav>
      </header>

      <section className="tp-hero" aria-labelledby="tp-hero-title">
        <div className="tp-hero-inner">
          <p className="tp-eyebrow">TAIPEI TRAVEL GOODS</p>
          <h1 id="tp-hero-title">
            把台北的美好
            <br />
            帶進你的旅程
          </h1>
          <p className="tp-hero-description">
            精選台北特色小物、旅行必備與紀念選品，
            <br className="tp-desktop-break" />
            也提供企業活動與品牌企劃的客製化服務。
          </p>
          <ul className="tp-highlights" aria-label="商品特色">
            {HIGHLIGHTS.map(({ label, icon: Icon }) => (
              <li key={label}>
                <button
                  type="button"
                  aria-pressed={activeHighlight === label}
                  onClick={() =>
                    setActiveHighlight((current) =>
                      current === label ? null : label,
                    )
                  }
                >
                  <Icon size={32} strokeWidth={1.45} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <span className="tp-hero-script" aria-hidden="true">
          Good Trips
          <br />
          Better Days
        </span>
      </section>

      <section className="tp-content" aria-label="旅遊小物商品清單">
        <div className="tp-toolbar">
          <label className="tp-search">
            <Search size={19} aria-hidden="true" />
            <span className="tp-visually-hidden">搜尋台北旅行小物</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜尋台北旅行小物…"
            />
          </label>
          <SelectBox label="商品分類" value={category} onChange={setCategory}>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectBox>
          <SelectBox
            label="排序方式"
            value={sort}
            onChange={(value) => setSort(value as SortOption)}
          >
            {SORT_OPTIONS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectBox>
          <SelectBox
            label="起價範圍"
            value={priceIndex}
            onChange={setPriceIndex}
          >
            {PRICE_RANGES.map((range, index) => (
              <option key={range.label} value={index}>
                {range.label}
              </option>
            ))}
          </SelectBox>
          <SelectBox
            label="客製化篩選"
            value={customFilter}
            onChange={setCustomFilter}
          >
            <option>{CUSTOM_FILTER_ALL}</option>
            <option>{CUSTOM_FILTER_ONLY}</option>
          </SelectBox>
          <span className="tp-result-count" role="status">
            共 {visible.length} 項商品
          </span>
          <div className="tp-view-toggle" aria-label="顯示方式">
            <button
              type="button"
              aria-label="格狀檢視"
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
            >
              <LayoutGrid size={20} />
            </button>
            <button
              type="button"
              aria-label="列表檢視"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              <List size={20} />
            </button>
          </div>
        </div>

        {isLoading ? (
          <p className="tp-page-state" role="status">
            載入中…
          </p>
        ) : isError ? (
          <div className="tp-page-state" role="alert">
            <p>商品載入失敗，請稍後重試。</p>
            <button type="button" onClick={() => void refetch()}>
              重新載入
            </button>
          </div>
        ) : (
          <div className={`tp-grid${view === "list" ? " is-list" : ""}`}>
            {visible.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favoriteSet.has(product.id)}
                onToggleFavorite={toggleFavorite}
                onOpenInquiry={openInquiry}
              />
            ))}
            {visible.length === 0 && (
              <div className="tp-empty">
                <h2>目前沒有符合條件的商品</h2>
                <p>
                  {favoritesOnly
                    ? "可以先把喜歡的商品加入收藏。"
                    : "可以調整關鍵字或篩選條件再試一次。"}
                </p>
                <Link href="/admin/products/new">前往後台新增商品</Link>
              </div>
            )}
          </div>
        )}
      </section>

      <footer className="tp-footer">
        <section id="custom-gifts">
          <h2>企業客製禮贈</h2>
          <p>可依活動、數量與規格規劃商品；網站詢價送出功能尚未開放。</p>
        </section>
        <section id="about-us">
          <h2>關於 Taipei Pick</h2>
          <p>精選旅行小物與在地選品，陪你把旅程中的美好帶回日常。</p>
        </section>
      </footer>
      {selectedProduct && (
        <InquiryDialog product={selectedProduct} onClose={closeDialog} />
      )}
    </main>
  );
}
