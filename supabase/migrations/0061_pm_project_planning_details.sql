-- Additional optional project planning details. Existing records remain NULL.
-- The PM room's existing access policies and immutable project history apply.
alter table public.pm_projects
  add column if not exists client_name text constraint pm_project_client_name_length
    check (client_name is null or length(client_name) <= 200),
  add column if not exists project_reference text constraint pm_project_reference_length
    check (project_reference is null or length(project_reference) <= 100),
  add column if not exists next_steps text constraint pm_project_next_steps_length
    check (next_steps is null or length(next_steps) <= 5000),
  add column if not exists risks text constraint pm_project_risks_length
    check (risks is null or length(risks) <= 5000);
