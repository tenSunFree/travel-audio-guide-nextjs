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
