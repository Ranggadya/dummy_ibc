package model

import "time"

type IBCAllocation struct {
	ID                 int64      `json:"id"`
	IBCNo              string     `json:"ibc_no"`
	TargetProductCode  string     `json:"target_product_code"`
	TargetBatchNo      *string    `json:"target_batch_no"`
	AssignedBy         string     `json:"assigned_by"`
	AssignedAt         time.Time  `json:"assigned_at"`
	Notes              *string    `json:"notes"`
	Status             string     `json:"status"` // ALLOCATED, IN_PROCESS, COMPLETED, CANCELLED
	CancelledBy        *string    `json:"cancelled_by"`
	CancelledAt        *time.Time `json:"cancelled_at"`
	CancellationReason *string    `json:"cancellation_reason"`
	CompletedAt        *time.Time `json:"completed_at"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`

	// Derived / Joined fields
	BadgeColor  string `json:"badge_color,omitempty"`
	ProductName string `json:"product_name,omitempty"`
}
