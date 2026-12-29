import { createMemo, For, Show } from "solid-js";
import { Icon } from "./Icon";
import { SelectMenu } from "./SelectMenu";

export const PAGE_SIZES = [12, 24, 48, 96] as const;
const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((size) => ({ value: String(size), label: String(size) }));

interface PaginationProps {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  label?: string;
}

type PageToken = number | string;

export function Pagination(props: PaginationProps) {
  const start = () =>
    props.total === 0 ? 0 : (Math.min(props.page, props.pageCount) - 1) * props.pageSize + 1;

  const end = () => Math.min(Math.min(props.page, props.pageCount) * props.pageSize, props.total);

  const pages = createMemo<PageToken[]>(() => {
    const total = props.pageCount;
    const current = Math.min(props.page, total);
    if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

    const wanted = [1, current - 1, current, current + 1, total]
      .filter((page) => page >= 1 && page <= total)
      .sort((a, b) => a - b);
    const unique = [...new Set(wanted)];
    const tokens: PageToken[] = [];
    let previous = 0;

    for (const page of unique) {
      if (page - previous > 1) tokens.push(`gap-${previous}`);
      tokens.push(page);
      previous = page;
    }

    return tokens;
  });

  const canPrev = () => props.page > 1;
  const canNext = () => props.page < props.pageCount;

  return (
    <nav class="pagination" aria-label={props.label ?? "Library pages"}>
      <p class="page-summary">
        Showing <strong>{start()}–{end()}</strong> of <strong>{props.total}</strong>
      </p>

      <div class="pager">
        <button
          type="button"
          class="pager-btn pager-step"
          disabled={!canPrev()}
          onClick={() => props.onPage(props.page - 1)}
          aria-label="Previous page"
          title="Previous page"
        >
          <Icon name="chevronLeft" size={15} />
        </button>

        <For each={pages()}>
          {(token) => (
            <Show
              when={typeof token === "number"}
              fallback={<span class="pager-ellipsis">…</span>}
            >
              <button
                type="button"
                class="pager-btn pager-number"
                classList={{ active: token === props.page }}
                onClick={() => props.onPage(token as number)}
                aria-label={`Page ${token}`}
                aria-current={token === props.page ? "page" : undefined}
              >
                {token}
              </button>
            </Show>
          )}
        </For>

        <button
          type="button"
          class="pager-btn pager-step"
          disabled={!canNext()}
          onClick={() => props.onPage(props.page + 1)}
          aria-label="Next page"
          title="Next page"
        >
          <Icon name="chevronRight" size={15} />
        </button>
      </div>

      <label class="page-size">
        <span class="page-size-label">Per page</span>
        <SelectMenu
          value={String(props.pageSize)}
          options={PAGE_SIZE_OPTIONS}
          onChange={(value) => props.onPageSize(Number(value))}
          ariaLabel="Items per page"
          class="page-size-menu"
          triggerClass="page-size-trigger"
          menuClass="page-size-options"
        />
      </label>
    </nav>
  );
}
