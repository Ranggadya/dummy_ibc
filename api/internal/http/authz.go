package http

import "ibc_center/api/internal/model"

// Semua user login boleh liat Monitor
func CanViewMonitor(u *model.User) bool {
	return u != nil
}

// Yang boleh EDIT monitor: administrator + operator
func CanEditMonitor(u *model.User) bool {
	if u == nil {
		return false
	}
	return u.Role == "administrator" || u.Role == "operator"
}

// Yang boleh buka halaman Admin User: cm administrator
func CanViewUserAdmin(u *model.User) bool {
	if u == nil {
		return false
	}
	return u.Role == "administrator"
}

func CanEditUserAdmin(u *model.User) bool {
	if u == nil {
		return false
	}
	return u.Role == "administrator"
}
