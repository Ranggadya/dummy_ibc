package model

import "time"

type MasterProduct struct {
	ID                int64     `json:"id"`
	BulkCode          string    `json:"bulk_code"`
	MinorCode         *string   `json:"minor_code"`
	ProductName       string    `json:"product_name"`
	IsCampaign        bool      `json:"is_campaign"`
	CampaignHoldHours int       `json:"campaign_hold_hours"`
	BadgeColor        string    `json:"badge_color"`
	Description       *string   `json:"description"`
	IsActive          bool      `json:"is_active"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
	CreatedBy         *string   `json:"created_by"`
	UpdatedBy         *string   `json:"updated_by"`
}
