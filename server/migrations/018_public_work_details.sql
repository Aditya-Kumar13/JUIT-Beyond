-- Location, employer and LinkedIn can no longer be hidden.
UPDATE alumni SET privacy = privacy - 'location' - 'employer' - 'linkedin';
