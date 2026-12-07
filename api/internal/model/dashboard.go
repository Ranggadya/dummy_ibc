package model

type StatusDistribution struct {
	Clean int `json:"clean"`
	Dirty int `json:"dirty"`
	Empty int `json:"empty"`
}

type DashboardSummary struct {
	ReadyToUse     int `json:"ready_to_use"`
	AvailableToUse int `json:"available_to_use"`
	NeedWash       int `json:"need_wash"`
	InUse          int `json:"in_use"`
	CleanHoldGt14  int `json:"clean_hold_gt_14"`
	IbcTotal       int `json:"ibc_total"`

	StatusDistribution StatusDistribution `json:"status_distribution"`
	WashList           []string           `json:"wash_list"`
}
