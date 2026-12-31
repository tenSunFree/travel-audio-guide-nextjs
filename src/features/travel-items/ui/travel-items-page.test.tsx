import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { randomUUID } from "node:crypto";
import type { Product } from "@/shared/api/product.schema";

jest.mock("next/link", () => {
  const MockLink = ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  );
  MockLink.displayName = "MockLink";
  return MockLink;
});

const listPublishedMock = jest.fn();
jest.mock("@/shared/api/product.repository", () => ({
  productRepository: {
    listPublished: (...args: unknown[]) => listPublishedMock(...args),
  },
}));

import { TravelItemsPage } from "./travel-items-page";

function makeProduct(overrides: Partial<Product> = {}): Product {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    name: "旅行收納包",
    slug: "travel-pouch",
    description: "輕巧防水收納包",
    category: "旅遊小物",
    imageUrl: "https://example.com/a.jpg",
    minPrice: 100,
    maxPrice: 200,
    status: "published",
    featured: false,
    tags: [],
    customizable: false,
    badge: "none",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TravelItemsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
});

describe("TravelItemsPage — loading and rendering", () => {
  it("shows a loading state before data arrives", () => {
    listPublishedMock.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByText("載入中…")).toBeInTheDocument();
  });

  it("renders every published product once loaded", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "商品甲" }),
      makeProduct({ name: "商品乙", slug: "item-b" }),
    ]);
    renderPage();

    expect(await screen.findByText("商品甲")).toBeInTheDocument();
    expect(screen.getByText("商品乙")).toBeInTheDocument();
  });

  it("shows the empty state with a link to admin when nothing matches", async () => {
    listPublishedMock.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("目前沒有符合條件的商品"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "前往後台新增商品" }),
    ).toHaveAttribute("href", "/admin/products/new");
  });
});

describe("TravelItemsPage — filtering", () => {
  it("filters by the search box", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "旅行收納包" }),
      makeProduct({ name: "隨行水壺", slug: "bottle" }),
    ]);
    renderPage();
    await screen.findByText("旅行收納包");

    await user.type(screen.getByPlaceholderText("搜尋台北旅行小物…"), "水壺");

    expect(screen.queryByText("旅行收納包")).not.toBeInTheDocument();
    expect(screen.getByText("隨行水壺")).toBeInTheDocument();
  });

  it("filters by category dropdown", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "分類甲商品", category: "旅遊小物" }),
      makeProduct({ name: "分類乙商品", slug: "b", category: "生活小物" }),
    ]);
    renderPage();
    await screen.findByText("分類甲商品");

    const selects = screen.getAllByRole("combobox");
    await user.selectOptions(selects[0], "生活小物");

    expect(screen.queryByText("分類甲商品")).not.toBeInTheDocument();
    expect(screen.getByText("分類乙商品")).toBeInTheDocument();
  });

  it("lists every distinct category plus the 全部分類 option", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "商品甲", category: "旅遊小物" }),
      makeProduct({ name: "商品乙", slug: "b", category: "生活小物" }),
      makeProduct({ name: "商品丙", slug: "c", category: "旅遊小物" }),
    ]);
    renderPage();
    await screen.findByText("商品甲");

    const categorySelect = screen.getAllByRole("combobox")[0];
    const options = Array.from(categorySelect.querySelectorAll("option")).map(
      (o) => o.textContent,
    );

    expect(options).toEqual(["全部分類", "旅遊小物", "生活小物"]);
  });
});

describe("TravelItemsPage — sorting", () => {
  it("sorts by price low to high", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "貴的", minPrice: 500, maxPrice: 600 }),
      makeProduct({
        name: "便宜的",
        slug: "cheap",
        minPrice: 50,
        maxPrice: 80,
      }),
    ]);
    renderPage();
    await screen.findByText("貴的");

    const selects = screen.getAllByRole("combobox");
    await user.selectOptions(selects[1], "價格低到高");

    const names = within(
      screen.getByRole("region", { name: "旅遊小物商品清單" }),
    )
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(names).toEqual(["便宜的", "貴的"]);
  });

  it("sorts by price high to low", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "便宜的", minPrice: 50, maxPrice: 80 }),
      makeProduct({
        name: "貴的",
        slug: "expensive",
        minPrice: 500,
        maxPrice: 900,
      }),
    ]);
    renderPage();
    await screen.findByText("便宜的");

    const selects = screen.getAllByRole("combobox");
    await user.selectOptions(selects[1], "價格高到低");

    const names = within(
      screen.getByRole("region", { name: "旅遊小物商品清單" }),
    )
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(names).toEqual(["貴的", "便宜的"]);
  });

  it("puts featured products first for default sorting (熱門優先)", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "一般商品", featured: false }),
      makeProduct({ name: "熱門商品", slug: "featured-one", featured: true }),
    ]);
    renderPage();
    await screen.findByText("一般商品");

    const names = within(
      screen.getByRole("region", { name: "旅遊小物商品清單" }),
    )
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(names).toEqual(["熱門商品", "一般商品"]);
  });
});

describe("TravelItemsPage — redesign behavior", () => {
  it("renders the brand, hero, price and inquiry action", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({ minPrice: 180, maxPrice: 320 }),
    ]);
    renderPage();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "把台北的美好",
    );
    expect(
      screen.getByRole("link", { name: "Taipei Pick 首頁" }),
    ).toHaveAttribute("href", "/travel-items");
    expect(await screen.findByText("旅行收納包")).toBeInTheDocument();
    expect(screen.getByText("NT$180")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "查看商品與詢價" }),
    ).toBeInTheDocument();
  });

  it("shares the search query between header and toolbar", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "旅行收納包" }),
      makeProduct({ name: "隨行水壺", slug: "bottle" }),
    ]);
    renderPage();
    await screen.findByText("旅行收納包");

    await user.type(screen.getByPlaceholderText("搜尋旅行小物…"), "水壺");
    expect(screen.getByPlaceholderText("搜尋台北旅行小物…")).toHaveValue(
      "水壺",
    );
    expect(screen.queryByText("旅行收納包")).not.toBeInTheDocument();
    expect(screen.getByText("隨行水壺")).toBeInTheDocument();
  });

  it("filters starting prices into non-overlapping intervals", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "百元款", minPrice: 100, maxPrice: 900 }),
      makeProduct({
        name: "三百元款",
        slug: "mid",
        minPrice: 300,
        maxPrice: 400,
      }),
      makeProduct({
        name: "高價款",
        slug: "expensive",
        minPrice: 501,
        maxPrice: 501,
      }),
    ]);
    renderPage();
    await screen.findByText("百元款");

    const select = screen.getByRole("combobox", { name: "起價範圍" });
    await user.selectOptions(select, "1");
    expect(screen.getByText("百元款")).toBeInTheDocument();
    expect(screen.queryByText("三百元款")).not.toBeInTheDocument();

    await user.selectOptions(select, "2");
    expect(screen.queryByText("百元款")).not.toBeInTheDocument();
    expect(screen.getByText("三百元款")).toBeInTheDocument();

    await user.selectOptions(select, "4");
    expect(screen.getByText("高價款")).toBeInTheDocument();
  });

  it("sorts high-to-low by the starting price, not maxPrice", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "低起價", minPrice: 100, maxPrice: 9999 }),
      makeProduct({
        name: "高起價",
        slug: "higher",
        minPrice: 500,
        maxPrice: 600,
      }),
    ]);
    renderPage();
    await screen.findByText("低起價");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "排序方式" }),
      "價格高到低",
    );
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .slice(0, 2)
        .map((item) => item.textContent),
    ).toEqual(["高起價", "低起價"]);
  });

  it("switches between grid and list views", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([makeProduct()]);
    const { container } = renderPage();
    await screen.findByText("旅行收納包");

    const grid = container.querySelector(".tp-grid");
    expect(grid).not.toHaveClass("is-list");
    await user.click(screen.getByRole("button", { name: "列表檢視" }));
    expect(grid).toHaveClass("is-list");
    await user.click(screen.getByRole("button", { name: "格狀檢視" }));
    expect(grid).not.toHaveClass("is-list");
  });

  it("toggles favorites and filters them without a backend", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "最愛商品" }),
      makeProduct({ name: "其他商品", slug: "another" }),
    ]);
    renderPage();
    await screen.findByText("最愛商品");

    const addButton = screen.getByRole("button", {
      name: "加入收藏：最愛商品",
    });
    await user.click(addButton);
    expect(
      screen.getByRole("button", { name: "取消收藏：最愛商品" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      JSON.parse(
        window.localStorage.getItem("taipei-pick:favorites:v1") ?? "[]",
      ),
    ).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "只看我的收藏" }));
    expect(screen.getByText("最愛商品")).toBeInTheDocument();
    expect(screen.queryByText("其他商品")).not.toBeInTheDocument();
  });

  it("opens a real product info dialog and does not imply a completed inquiry", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([makeProduct()]);
    renderPage();
    await screen.findByText("旅行收納包");

    await user.click(screen.getByRole("button", { name: "查看商品與詢價" }));
    const dialog = screen.getByRole("dialog", { name: "旅行收納包" });
    expect(dialog).toHaveTextContent("尚未串接詢價送出服務");
    expect(
      (
        screen.getByRole("textbox", {
          name: "詢價內容（可自行修改複製後的文字）",
        }) as HTMLTextAreaElement
      ).value,
    ).toContain("旅行收納包");
    await user.click(screen.getByRole("button", { name: "關閉" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("toggles the navigation menu", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([]);
    renderPage();
    const open = screen.getByRole("button", { name: "開啟選單" });
    await user.click(open);
    expect(screen.getByRole("navigation", { name: "展開導覽" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "關閉選單" }));
    expect(
      screen.queryByRole("navigation", { name: "展開導覽" }),
    ).not.toBeInTheDocument();
  });
});

describe("TravelItemsPage — badges, tags and customization", () => {
  it("shows the badge label, and falls back to the category without one", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({
        name: "有徽章",
        badge: "bestseller",
        updatedAt: "2026-02-01T00:00:00.000Z",
        category: "旅遊小物",
      }),
      makeProduct({
        name: "無徽章",
        slug: "no-badge",
        badge: "none",
        updatedAt: "2026-01-01T00:00:00.000Z",
        category: "收納用品",
      }),
    ]);
    const { container } = renderPage();
    await screen.findByText("有徽章");

    const badges = Array.from(container.querySelectorAll(".tp-badge"));
    expect(badges.map((b) => b.textContent)).toEqual(["熱銷", "收納用品"]);
    expect(badges[0]).toHaveClass("is-bestseller");
  });

  it("renders up to three tags on the card", async () => {
    listPublishedMock.mockResolvedValue([
      makeProduct({ tags: ["可客製", "多色可選", "台北限定", "第四個"] }),
    ]);
    const { container } = renderPage();
    await screen.findByText("旅行收納包");

    const chips = Array.from(container.querySelectorAll(".tp-chips span")).map(
      (c) => c.textContent,
    );
    expect(chips).toEqual(["可客製", "多色可選", "台北限定"]);
  });

  it("searches product tags", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "甲商品", tags: ["防潑水"] }),
      makeProduct({ name: "乙商品", slug: "b", tags: [] }),
    ]);
    renderPage();
    await screen.findByText("甲商品");

    await user.type(screen.getByPlaceholderText("搜尋台北旅行小物…"), "防潑水");

    expect(screen.getByText("甲商品")).toBeInTheDocument();
    expect(screen.queryByText("乙商品")).not.toBeInTheDocument();
  });

  it("filters customizable products with the 可客製化 dropdown", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "客製款", customizable: true }),
      makeProduct({ name: "現貨款", slug: "stock", customizable: false }),
    ]);
    renderPage();
    await screen.findByText("客製款");
    expect(screen.getByText("現貨款")).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "客製化篩選" }),
      "僅看可客製",
    );

    expect(screen.getByText("客製款")).toBeInTheDocument();
    expect(screen.queryByText("現貨款")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("共 1 項商品");
  });

  it("filters by a hero highlight (tag) and toggles it off again", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "收納商品", tags: ["行李收納"] }),
      makeProduct({ name: "其他商品", slug: "other", tags: ["戶外探索"] }),
    ]);
    renderPage();
    await screen.findByText("收納商品");

    const highlight = screen.getByRole("button", { name: "行李收納" });
    await user.click(highlight);
    expect(highlight).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("收納商品")).toBeInTheDocument();
    expect(screen.queryByText("其他商品")).not.toBeInTheDocument();

    await user.click(highlight);
    expect(highlight).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("其他商品")).toBeInTheDocument();
  });

  it("uses the customizable flag for the 客製禮贈 highlight", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "客製款", customizable: true }),
      makeProduct({ name: "現貨款", slug: "stock" }),
    ]);
    renderPage();
    await screen.findByText("客製款");

    await user.click(screen.getByRole("button", { name: "客製禮贈" }));

    expect(screen.getByText("客製款")).toBeInTheDocument();
    expect(screen.queryByText("現貨款")).not.toBeInTheDocument();
  });
});

describe("TravelItemsPage — review regressions", () => {
  const FAVORITES_KEY = "taipei-pick:favorites:v1";

  it("filters by the same rounded price that the card shows", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([
      makeProduct({ name: "小數價格", minPrice: 100.0004, maxPrice: 200 }),
    ]);
    renderPage();
    await screen.findByText("小數價格");
    expect(screen.getByText("NT$100")).toBeInTheDocument();

    const select = screen.getByRole("combobox", { name: "起價範圍" });
    await user.selectOptions(select, "NT$100 以下");
    expect(screen.getByText("小數價格")).toBeInTheDocument();
    await user.selectOptions(select, "NT$101–300");
    expect(screen.queryByText("小數價格")).not.toBeInTheDocument();
  });

  it("asks the user to copy again after the inquiry text is edited", async () => {
    const user = userEvent.setup();
    listPublishedMock.mockResolvedValue([makeProduct()]);
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "查看商品與詢價" }),
    );

    await user.click(screen.getByRole("button", { name: "複製詢價內容" }));
    await screen.findByRole("button", { name: "已複製詢價內容" });
    await user.type(
      screen.getByRole("textbox", { name: /詢價內容/ }),
      "100 個",
    );

    expect(
      screen.getByRole("button", { name: "複製詢價內容" }),
    ).toBeInTheDocument();
  });

  it("keeps a favorite that another tab saved in the meantime", async () => {
    const user = userEvent.setup();
    const product = makeProduct();
    listPublishedMock.mockResolvedValue([product]);
    renderPage();
    const button = await screen.findByRole("button", {
      name: "加入收藏：旅行收納包",
    });

    // 模擬另一個分頁已寫入，但這個分頁還沒收到 storage 事件。
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(["other-tab"]));
    await user.click(button);

    expect(
      JSON.parse(window.localStorage.getItem(FAVORITES_KEY) ?? "[]"),
    ).toEqual(["other-tab", product.id]);
  });

  it("counts only favorites that are still in the catalog", async () => {
    const product = makeProduct();
    window.localStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify([product.id, "unpublished-product"]),
    );
    listPublishedMock.mockResolvedValue([product]);
    renderPage();
    await screen.findByText("旅行收納包");

    expect(
      screen.getByRole("button", { name: "只看我的收藏" }),
    ).toHaveTextContent(/^1$/);
  });
});
