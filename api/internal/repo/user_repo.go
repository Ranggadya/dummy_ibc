package repo

import (
	"context"
	"strings"

	"ibc_center/api/internal/model"

	"github.com/jackc/pgx/v5/pgxpool"
)

type UserRepo struct{ db *pgxpool.Pool }

func NewUserRepo(db *pgxpool.Pool) *UserRepo { return &UserRepo{db: db} }

// mapRoleFromArea menentukan role AKSES berdasarkan area/jabatan.
// - "developer"                       -> "administrator"
// - "compounding","weighing","packing","filling" -> "operator"
// - mengandung "supervisor"/"manager"/"site head" -> "all_users"
// - selain itu: default "all_users"
func mapRoleFromArea(area string) string {
	a := strings.ToLower(strings.TrimSpace(area))

	switch {
	case a == "developer":
		return "administrator"
	case a == "compounding",
		a == "weighing",
		a == "packing",
		a == "filling":
		return "operator"
	case strings.Contains(a, "supervisor"),
		strings.Contains(a, "manager"),
		strings.Contains(a, "site head"):
		return "all_users"
	default:
		return "all_users"
	}
}

func (r *UserRepo) FindByUsername(ctx context.Context, uname string) (*model.User, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id,
		       username,
		       full_name,
		       password_hash,
		       role,
		       COALESCE(user_group, '') AS user_group,
		       COALESCE(area, '')       AS area,
		       email,
		       last_login,
		       created_by_md,
		       is_active,
		       created_at
		FROM users
		WHERE lower(username) = lower($1)
	`, uname)

	var u model.User
	if err := row.Scan(
		&u.ID,
		&u.Username,
		&u.FullName,
		&u.PasswordHash,
		&u.Role,
		&u.UserGroup,
		&u.Area,
		&u.Email,
		&u.LastLogin,
		&u.CreatedByMD,
		&u.IsActive,
		&u.CreatedAt,
	); err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepo) FindByUsernameAndPassword(ctx context.Context, uname, plain string) (*model.User, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id,
		       username,
		       full_name,
		       password_hash,
		       role,
		       COALESCE(user_group, '') AS user_group,
		       COALESCE(area, '')       AS area,
		       email,
		       last_login,
		       created_by_md,
		       is_active,
		       created_at
		FROM users
		WHERE lower(username) = lower($1)
		  AND password_hash = crypt($2, password_hash)
	`, uname, plain)

	var u model.User
	if err := row.Scan(
		&u.ID,
		&u.Username,
		&u.FullName,
		&u.PasswordHash,
		&u.Role,
		&u.UserGroup,
		&u.Area,
		&u.Email,
		&u.LastLogin,
		&u.CreatedByMD,
		&u.IsActive,
		&u.CreatedAt,
	); err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepo) FindByID(ctx context.Context, id string) (*model.User, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id,
		       username,
		       full_name,
		       password_hash,
		       role,
		       COALESCE(user_group, '') AS user_group,
		       COALESCE(area, '')       AS area,
		       email,
		       last_login,
		       created_by_md,
		       is_active,
		       created_at
		FROM users
		WHERE id = $1
	`, id)

	var u model.User
	if err := row.Scan(
		&u.ID,
		&u.Username,
		&u.FullName,
		&u.PasswordHash,
		&u.Role,
		&u.UserGroup,
		&u.Area,
		&u.Email,
		&u.LastLogin,
		&u.CreatedByMD,
		&u.IsActive,
		&u.CreatedAt,
	); err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepo) ListUsers(ctx context.Context) ([]model.User, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id,
		       username,
		       full_name,
		       password_hash,
		       role,
		       COALESCE(user_group, '') AS user_group,
		       COALESCE(area, '')       AS area,
		       email,
		       last_login,
		       created_by_md,
		       is_active,
		       created_at
		FROM users
		ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var users []model.User
	for rows.Next() {
		var u model.User
		if err := rows.Scan(
			&u.ID,
			&u.Username,
			&u.FullName,
			&u.PasswordHash,
			&u.Role,
			&u.UserGroup,
			&u.Area,
			&u.Email,
			&u.LastLogin,
			&u.CreatedByMD,
			&u.IsActive,
			&u.CreatedAt,
		); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

// CreateUser menerima userGroup (departemen) & area.
// role akses ditentukan dari area via mapRoleFromArea.
func (r *UserRepo) CreateUser(
	ctx context.Context,
	username, fullName, plainPassword, userGroup, area, email, createdBy string,
) (*model.User, error) {

	role := mapRoleFromArea(area)

	row := r.db.QueryRow(ctx, `
		INSERT INTO users (
			username,
			full_name,
			password_hash,
			role,
			user_group,
			area,
			email,
			created_by_md,
			is_active
		)
		VALUES ($1, $2, crypt($3, gen_salt('bf')), $4, $5, $6, $7, false, true)
		RETURNING id,
		          username,
		          full_name,
		          password_hash,
		          role,
		          COALESCE(user_group, '') AS user_group,
		          COALESCE(area, '')       AS area,
		          email,
		          last_login,
		          created_by_md,
		          is_active,
		          created_at
	`, username, fullName, plainPassword, role, userGroup, area, email)

	var u model.User
	if err := row.Scan(
		&u.ID,
		&u.Username,
		&u.FullName,
		&u.PasswordHash,
		&u.Role,
		&u.UserGroup,
		&u.Area,
		&u.Email,
		&u.LastLogin,
		&u.CreatedByMD,
		&u.IsActive,
		&u.CreatedAt,
	); err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *UserRepo) SetActive(ctx context.Context, id string, active bool) error {
	_, err := r.db.Exec(ctx, `
		UPDATE users
		SET is_active = $2
		WHERE id = $1
	`, id, active)
	return err
}

// UpdateLastLogin mengupdate kolom last_login ke waktu sekarang.
func (r *UserRepo) UpdateLastLogin(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE users
		SET last_login = now()
		WHERE id = $1
	`, id)
	return err
}
