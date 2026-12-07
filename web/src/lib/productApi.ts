import api from "./http";

export type MasterProduct = {
  id: string;
  bulk_code: string;
  minor_code?: string | null;
  product_name: string;
  is_campaign: boolean;
  campaign_hold_hours: number;
  badge_color: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  created_by?: string | null;
  updated_at: string;
  updated_by?: string | null;
};

export type CreateProductInput = {
  bulk_code: string;
  minor_code?: string;
  product_name: string;
  is_campaign: boolean;
  campaign_hold_hours?: number;
  badge_color?: string;
  description?: string;
};

export type UpdateProductInput = {
  bulk_code: string;
  minor_code?: string;
  product_name: string;
  is_campaign: boolean;
  campaign_hold_hours: number;
  badge_color: string;
  description?: string;
  reason: string;
};

export type IBCAllocation = {
  id: string;
  ibc_no: string;
  product_code: string;
  product_name?: string;
  badge_color?: string;
  target_batch_no?: string | null;
  status: "allocated" | "completed" | "cancelled";
  allocated_by: string;
  allocated_at: string;
  completed_at?: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  notes?: string | null;
};

export type AllocateIBCInput = {
  ibc_no: string;
  product_code: string;
  target_batch_no?: string;
  notes?: string;
};

export type UnallocateIBCInput = {
  ibc_no: string;
  reason: string;
};

export async function fetchProducts(includeInactive = false): Promise<MasterProduct[]> {
  const { data } = await api.get<{ items: MasterProduct[] }>("/products", {
    params: { include_inactive: includeInactive ? "true" : "false" },
  });
  return data.items || [];
}

export async function fetchProduct(id: string): Promise<MasterProduct> {
  const { data } = await api.get<{ item: MasterProduct }>(`/products/${id}`);
  return data.item;
}

export async function createProduct(input: CreateProductInput): Promise<MasterProduct> {
  const { data } = await api.post<{ item: MasterProduct }>("/admin/products", input);
  return data.item;
}

export async function updateProduct(id: string, input: UpdateProductInput): Promise<MasterProduct> {
  const { data } = await api.put<{ item: MasterProduct }>(`/admin/products/${id}`, input);
  return data.item;
}

export async function deleteProduct(id: string, reason: string): Promise<void> {
  await api.delete(`/admin/products/${id}`, { data: { reason } } as any);
}

export async function allocateIBC(input: AllocateIBCInput): Promise<IBCAllocation> {
  const { data } = await api.post<{ item: IBCAllocation }>("/ibc/allocate", input);
  return data.item;
}

export async function unallocateIBC(input: UnallocateIBCInput): Promise<void> {
  await api.post("/ibc/unallocate", input);
}

export async function fetchAllocations(ibc_no?: string): Promise<IBCAllocation[]> {
  const { data } = await api.get<{ items: IBCAllocation[] }>("/ibc/allocations", {
    params: ibc_no ? { ibc_no } : undefined,
  });
  return data.items || [];
}
