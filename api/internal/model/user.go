package model

import "time"

type User struct {
	ID           string     `db:"id"            json:"id"`
	Username     string     `db:"username"      json:"username"`
	FullName     string     `db:"full_name"     json:"full_name"`
	PasswordHash string     `db:"password_hash" json:"-"`
	Role         string     `db:"role"          json:"role"`
	Area         string     `db:"area"          json:"area"`
	UserGroup    string     `db:"user_group"    json:"user_group"`
	CreatedByMD  bool       `db:"created_by_md" json:"created_by_md"`
	IsActive     bool       `db:"is_active"     json:"is_active"`
	CreatedAt    time.Time  `db:"created_at"    json:"created_at"`
	Email        *string    `db:"email" json:"email"`
	LastLogin    *time.Time `db:"last_login" json:"last_login"`
}
